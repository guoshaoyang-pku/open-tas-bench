import crypto from 'node:crypto';

export const FRAMERATE = 60;
export const DT = 1 / FRAMERATE;

export const CONFIG = {
  GRID: { COLS: 16, ROWS: 12, CELL_SIZE: 40 },
  ECONOMY: { START_GOLD: 150, START_LIVES: 20, SELL_REFUND: 0.7 },
  WAVE: { BETWEEN_WAVES: 5000 },
  COMBAT: { PROJECTILE_SPEED: 600 },
};

const UPGRADE_COST_1 = 100;
const UPGRADE_COST_2 = 200;

export const TOWERS = {
  archer: {
    1: { type: 'archer', level: 1, cost: 50, upgradeCost: UPGRADE_COST_1, damage: 20, range: 100, attackSpeed: 1.0, effect: 'none' },
    2: { type: 'archer', level: 2, cost: 50, upgradeCost: UPGRADE_COST_2, damage: 30, range: 120, attackSpeed: 1.2, effect: 'none' },
    3: { type: 'archer', level: 3, cost: 50, upgradeCost: 0, damage: 40, range: 140, attackSpeed: 1.5, effect: 'none' },
  },
  frost: {
    1: { type: 'frost', level: 1, cost: 75, upgradeCost: UPGRADE_COST_1, damage: 10, range: 90, attackSpeed: 1.0, effect: 'slow', slowFactor: 0.5, slowDuration: 1000 },
    2: { type: 'frost', level: 2, cost: 75, upgradeCost: UPGRADE_COST_2, damage: 15, range: 108, attackSpeed: 1.2, effect: 'slow', slowFactor: 0.4, slowDuration: 1500 },
    3: { type: 'frost', level: 3, cost: 75, upgradeCost: 0, damage: 20, range: 126, attackSpeed: 1.5, effect: 'slow', slowFactor: 0.3, slowDuration: 2000 },
  },
  cannon: {
    1: { type: 'cannon', level: 1, cost: 100, upgradeCost: UPGRADE_COST_1, damage: 30, range: 80, attackSpeed: 0.5, effect: 'splash', splashRadius: 50 },
    2: { type: 'cannon', level: 2, cost: 100, upgradeCost: UPGRADE_COST_2, damage: 45, range: 96, attackSpeed: 0.6, effect: 'splash', splashRadius: 60 },
    3: { type: 'cannon', level: 3, cost: 100, upgradeCost: 0, damage: 60, range: 112, attackSpeed: 0.75, effect: 'splash', splashRadius: 70 },
  },
};

export const ENEMIES = {
  normal: { type: 'normal', hp: 100, speed: 60, reward: 10, size: 10, isFlying: false },
  fast: { type: 'fast', hp: 60, speed: 100, reward: 15, size: 9, isFlying: false },
  heavy: { type: 'heavy', hp: 300, speed: 30, reward: 25, size: 13, isFlying: false },
  flying: { type: 'flying', hp: 80, speed: 80, reward: 20, size: 11, isFlying: true },
  boss: { type: 'boss', hp: 1000, speed: 25, reward: 100, size: 18, isFlying: false },
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseMap(rows) {
  const cells = [];
  let start = { x: 0, y: 0 };
  let end = { x: 0, y: 0 };
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    const rowCells = [];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '#') rowCells.push('blocked');
      else if (ch === '.' || ch === 'S' || ch === 'E') {
        rowCells.push('path');
        if (ch === 'S') start = { x, y };
        if (ch === 'E') end = { x, y };
      } else {
        rowCells.push('grass');
      }
    }
    cells.push(rowCells);
  }
  return { cells, start, end };
}

export class MapGrid {
  constructor(cells, startCell, endCell) {
    this.cells = cells;
    this.cols = cells[0].length;
    this.rows = cells.length;
    this.startCell = startCell;
    this.endCell = endCell;
  }

  cellToWorld(cell) {
    return {
      x: cell.x * CONFIG.GRID.CELL_SIZE + CONFIG.GRID.CELL_SIZE / 2,
      y: cell.y * CONFIG.GRID.CELL_SIZE + CONFIG.GRID.CELL_SIZE / 2,
    };
  }

  inBounds(cell) {
    return cell.x >= 0 && cell.x < this.cols && cell.y >= 0 && cell.y < this.rows;
  }

  isPassable(cell) {
    if (!this.inBounds(cell)) return false;
    return this.cells[cell.y][cell.x] !== 'blocked';
  }

  isBuildable(cell) {
    if (!this.inBounds(cell)) return false;
    return this.cells[cell.y][cell.x] === 'grass';
  }
}

const NEIGHBORS = [
  { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
  { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

function heuristic(a, b) {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

export function findPath(grid, start, goal) {
  if (!grid.isPassable(start) || !grid.isPassable(goal)) return [];
  if (start.x === goal.x && start.y === goal.y) return [start];

  const open = [{ pos: start, g: 0, f: heuristic(start, goal), parent: null }];
  const gScore = new Map([[`${start.x},${start.y}`, 0]]);
  const closed = new Set();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const ck = `${current.pos.x},${current.pos.y}`;
    if (current.pos.x === goal.x && current.pos.y === goal.y) {
      const path = [];
      let cur = current;
      while (cur) {
        path.unshift(cur.pos);
        cur = cur.parent;
      }
      return path;
    }
    closed.add(ck);

    for (const off of NEIGHBORS) {
      const np = { x: current.pos.x + off.x, y: current.pos.y + off.y };
      const nk = `${np.x},${np.y}`;
      if (!grid.isPassable(np) || closed.has(nk)) continue;
      if (off.x !== 0 && off.y !== 0) {
        if (!grid.isPassable({ x: current.pos.x + off.x, y: current.pos.y }) ||
            !grid.isPassable({ x: current.pos.x, y: current.pos.y + off.y })) {
          continue;
        }
      }
      const moveCost = off.x !== 0 && off.y !== 0 ? Math.SQRT2 : 1;
      const tentativeG = current.g + moveCost;
      const existingG = gScore.get(nk);
      if (existingG !== undefined && tentativeG >= existingG) continue;
      gScore.set(nk, tentativeG);
      const existingNode = open.find((n) => n.pos.x === np.x && n.pos.y === np.y);
      if (existingNode) {
        existingNode.g = tentativeG;
        existingNode.f = tentativeG + heuristic(np, goal);
        existingNode.parent = current;
      } else {
        open.push({ pos: np, g: tentativeG, f: tentativeG + heuristic(np, goal), parent: current });
      }
    }
  }
  return [];
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

export class HeadlessTD {
  constructor(scenario) {
    this.scenario = scenario;
    const { cells, start, end } = parseMap(scenario.rows);
    this.grid = new MapGrid(cells, start, end);
    this.rawPath = findPath(this.grid, start, end);
    this.path = this.rawPath.map((p) => this.grid.cellToWorld(p));

    this.waves = scenario.waves.map((w) => ({
      index: w.index,
      bonus: w.bonus,
      spawns: w.spawns.map((s) => ({ ...s })),
    }));

    this.gold = scenario.startGold;
    this.lives = scenario.startLives;
    this.startingGold = scenario.startGold;
    this.startingLives = scenario.startLives;
    this.goldSpent = 0;

    this.waveIndex = 0;
    this.wavesCleared = 0;
    this.spawnTimer = 0;
    this.spawnsRemaining = [];
    this.betweenWaves = false;
    this.betweenTimer = 0;
    this.waveActive = false;
    this.finished = false;
    this.phase = 'playing';

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.tick = 0;
    this.gameTime = 0;

    this.enemySeq = 0;
    this.towerSeq = 0;
    this.projSeq = 0;

    this.enemiesSpawned = 0;
    this.enemiesKilled = 0;
    this.enemiesLeaked = 0;
    this.validActions = 0;
    this.invalidActions = 0;
  }

  startNextWave() {
    if (this.finished || this.phase === 'win' || this.phase === 'over') return false;
    if (this.waveActive) return false;
    if (this.waveIndex >= this.waves.length) {
      this.finished = true;
      return false;
    }
    const wave = this.waves[this.waveIndex];
    this.spawnsRemaining = wave.spawns.map((s) => ({ ...s }));
    this.spawnTimer = 0;
    this.betweenWaves = false;
    this.betweenTimer = 0;
    this.waveActive = true;
    this.phase = 'playing';
    return true;
  }

  placeTower(towerType, x, y) {
    if (this.phase !== 'playing' && this.phase !== 'betweenWaves') return false;
    const spec = TOWERS[towerType]?.[1];
    if (!spec) return false;
    if (!this.grid.isBuildable({ x, y })) return false;
    if (this.towers.some((t) => t.cellX === x && t.cellY === y)) return false;
    if (this.gold < spec.cost) return false;

    this.gold -= spec.cost;
    this.goldSpent += spec.cost;
    const pos = this.grid.cellToWorld({ x, y });
    this.towers.push({
      id: `tower_${++this.towerSeq}`,
      type: towerType,
      level: 1,
      cellX: x,
      cellY: y,
      position: pos,
      data: { ...spec },
      totalInvested: spec.cost,
      cooldown: 0,
    });
    return true;
  }

  upgradeTower(x, y) {
    if (this.phase !== 'playing' && this.phase !== 'betweenWaves') return false;
    const tower = this.towers.find((t) => t.cellX === x && t.cellY === y);
    if (!tower || tower.level >= 3) return false;
    const cost = tower.data.upgradeCost;
    if (cost <= 0 || this.gold < cost) return false;
    const nextSpec = TOWERS[tower.type][tower.level + 1];
    this.gold -= cost;
    this.goldSpent += cost;
    tower.level += 1;
    tower.data = { ...nextSpec };
    tower.totalInvested += cost;
    return true;
  }

  sellTower(x, y) {
    if (this.phase !== 'playing' && this.phase !== 'betweenWaves') return false;
    const idx = this.towers.findIndex((t) => t.cellX === x && t.cellY === y);
    if (idx === -1) return false;
    const tower = this.towers[idx];
    const refund = Math.floor(tower.totalInvested * CONFIG.ECONOMY.SELL_REFUND);
    this.gold += refund;
    this.towers.splice(idx, 1);
    return true;
  }

  applyAction(act) {
    let ok = false;
    if (act.type === 'placeTower') ok = this.placeTower(act.towerType, act.x, act.y);
    else if (act.type === 'upgradeTower') ok = this.upgradeTower(act.x, act.y);
    else if (act.type === 'sellTower') ok = this.sellTower(act.x, act.y);
    else if (act.type === 'startNextWave') ok = this.startNextWave();
    if (ok) this.validActions += 1;
    else this.invalidActions += 1;
    return ok;
  }

  step() {
    if (this.phase === 'win' || this.phase === 'over') return;
    this.tick += 1;
    this.gameTime = this.tick * DT;

    // 1. Wave update (including betweenWaves countdown so headless never stalls)
    if (this.betweenWaves) {
      this.betweenTimer -= DT * 1000;
      if (this.betweenTimer <= 0) {
        this.startNextWave();
      }
    } else if (this.waveActive) {
      this.spawnTimer -= DT * 1000;
      if (this.spawnTimer <= 0 && this.spawnsRemaining.length > 0) {
        const spec = this.spawnsRemaining[0];
        const data = ENEMIES[spec.type];
        this.enemies.push({
          id: `enemy_${++this.enemySeq}`,
          type: spec.type,
          data,
          hp: data.hp,
          maxHp: data.hp,
          position: { ...this.path[0] },
          pathIndex: 0,
          subPathProgress: 0,
          reward: data.reward,
          status: 'alive',
          slowFactor: 1,
          slowEndTime: 0,
          isFlying: data.isFlying,
        });
        this.enemiesSpawned += 1;
        spec.count -= 1;
        if (spec.count <= 0) this.spawnsRemaining.shift();
        this.spawnTimer = this.spawnsRemaining.length > 0 ? this.spawnsRemaining[0].interval : 0;
      }
    }

    // 2. Move enemies
    for (const e of this.enemies) {
      if (e.status !== 'alive') continue;
      if (e.slowFactor < 1 && this.gameTime >= e.slowEndTime) e.slowFactor = 1;
      if (e.pathIndex >= this.path.length - 1) {
        e.status = 'escaped';
        continue;
      }
      let remaining = e.data.speed * e.slowFactor * DT;
      while (remaining > 0 && e.pathIndex < this.path.length - 1) {
        const target = this.path[e.pathIndex + 1];
        const dx = target.x - e.position.x;
        const dy = target.y - e.position.y;
        const dist = Math.hypot(dx, dy);
        if (e.subPathProgress + remaining >= dist) {
          remaining -= dist - e.subPathProgress;
          e.position.x = target.x;
          e.position.y = target.y;
          e.subPathProgress = 0;
          e.pathIndex += 1;
        } else {
          e.position.x += dx * (remaining / dist);
          e.position.y += dy * (remaining / dist);
          e.subPathProgress += remaining;
          remaining = 0;
        }
      }
      if (e.pathIndex >= this.path.length - 1) e.status = 'escaped';
    }

    // 3. Towers acquire target & fire
    for (const tower of this.towers) {
      tower.cooldown = Math.max(0, tower.cooldown - DT);
      if (tower.cooldown > 0) continue;
      let best = null;
      let bestDist = -1;
      const r2 = tower.data.range * tower.data.range;
      for (const e of this.enemies) {
        if (e.status !== 'alive') continue;
        const dx = e.position.x - tower.position.x;
        const dy = e.position.y - tower.position.y;
        if (dx * dx + dy * dy > r2) continue;
        const pathDist = e.pathIndex + e.subPathProgress;
        if (pathDist > bestDist) {
          bestDist = pathDist;
          best = e;
        }
      }
      if (best) {
        this.projectiles.push({
          id: `proj_${++this.projSeq}`,
          towerType: tower.type,
          position: { ...tower.position },
          target: best,
          lastTargetPos: { ...best.position },
          speed: CONFIG.COMBAT.PROJECTILE_SPEED,
          damage: tower.data.damage,
          effect: tower.data.effect,
          splashRadius: tower.data.splashRadius,
          slowFactor: tower.data.slowFactor,
          slowDuration: tower.data.slowDuration,
        });
        tower.cooldown = 1 / tower.data.attackSpeed;
      }
    }

    // 4. Projectiles move & hit
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const aim = p.target.status === 'alive' ? p.target.position : p.lastTargetPos;
      if (p.target.status === 'alive') p.lastTargetPos = { ...p.target.position };
      const dx = aim.x - p.position.x;
      const dy = aim.y - p.position.y;
      const dist = Math.hypot(dx, dy);
      const moveDist = p.speed * DT;
      if (moveDist >= dist) {
        p.position.x = aim.x;
        p.position.y = aim.y;
        this.applyHit(p);
        this.projectiles.splice(i, 1);
      } else {
        p.position.x += (dx / dist) * moveDist;
        p.position.y += (dy / dist) * moveDist;
      }
    }

    // 5. Resolve dead / escaped enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.slowFactor < 1 && this.gameTime >= e.slowEndTime) e.slowFactor = 1;
      if (e.status === 'dead') {
        this.gold += e.reward;
        this.enemiesKilled += 1;
        this.enemies.splice(i, 1);
      } else if (e.status === 'escaped') {
        this.lives = Math.max(0, this.lives - 1);
        this.enemiesLeaked += 1;
        this.enemies.splice(i, 1);
      }
    }

    // 6. Phase transitions
    if (this.lives <= 0) {
      this.phase = 'over';
      return;
    }
    if (this.phase === 'playing' && this.waveActive && this.spawnsRemaining.length === 0 && this.enemies.length === 0) {
      const bonus = this.waves[this.waveIndex]?.bonus ?? 0;
      this.waveActive = false;
      this.wavesCleared += 1;
      this.waveIndex += 1;
      this.gold += bonus;
      if (this.waveIndex >= this.waves.length) {
        this.finished = true;
        this.phase = 'win';
      } else {
        this.betweenWaves = true;
        this.betweenTimer = CONFIG.WAVE.BETWEEN_WAVES;
        this.phase = 'betweenWaves';
      }
    }
  }

  applyHit(proj) {
    if (proj.target.status === 'alive') {
      proj.target.hp -= proj.damage;
      if (proj.target.hp <= 0) {
        proj.target.hp = 0;
        proj.target.status = 'dead';
      }
      if (proj.effect === 'slow' && proj.slowFactor && proj.slowDuration && proj.target.status === 'alive') {
        const endTime = this.gameTime + proj.slowDuration / 1000;
        if (endTime >= proj.target.slowEndTime && !(endTime - proj.target.slowEndTime < 0.1 && proj.slowFactor >= proj.target.slowFactor)) {
          proj.target.slowFactor = Math.min(proj.target.slowFactor, proj.slowFactor);
          proj.target.slowEndTime = endTime;
        }
      }
    }
    if (proj.effect === 'splash' && proj.splashRadius) {
      const r2 = proj.splashRadius * proj.splashRadius;
      for (const e of this.enemies) {
        if (e === proj.target || e.status !== 'alive') continue;
        const dx = e.position.x - proj.position.x;
        const dy = e.position.y - proj.position.y;
        if (dx * dx + dy * dy <= r2) {
          e.hp -= proj.damage;
          if (e.hp <= 0) {
            e.hp = 0;
            e.status = 'dead';
          }
        }
      }
    }
  }

  getSummary() {
    const score = this.lives * 100 + this.gold;
    const solved = this.phase === 'win';
    const stateObj = {
      level_id: this.scenario.level_id,
      phase: this.phase,
      solved,
      tick: this.tick,
      waves_cleared: this.wavesCleared,
      total_waves: this.waves.length,
      lives: this.lives,
      gold: this.gold,
      gold_spent: this.goldSpent,
      score,
      enemies_spawned: this.enemiesSpawned,
      enemies_killed: this.enemiesKilled,
      enemies_leaked: this.enemiesLeaked,
      towers: this.towers.map((t) => [t.type, t.level, t.cellX, t.cellY]),
      valid_actions: this.validActions,
      invalid_actions: this.invalidActions,
      enemies_rem: this.enemies.map((e) => [e.type, round3(e.hp), round3(e.position.x), round3(e.position.y)]),
    };
    const stateSha = `sha256:${crypto.createHash('sha256').update(JSON.stringify(stateObj)).digest('hex')}`;
    return {
      status: solved ? 'win' : this.phase === 'over' ? 'loss' : 'timeout',
      solved,
      waves_cleared: this.wavesCleared,
      total_waves: this.waves.length,
      lives_remaining: this.lives,
      starting_life: this.startingLives,
      gold_spent: this.goldSpent,
      money_remaining: this.gold,
      score,
      enemies_spawned: this.enemiesSpawned,
      enemies_killed: this.enemiesKilled,
      enemies_leaked: this.enemiesLeaked,
      final_path_length: this.rawPath.length,
      towers_count: this.towers.length,
      valid_actions: this.validActions,
      invalid_actions: this.invalidActions,
      ticks: this.tick,
      state_sha256: stateSha,
    };
  }
}

export function replayActions(scenario, actions, maxTicks = 60 * 600) {
  const sim = new HeadlessTD(scenario);
  const byTick = new Map();
  for (const a of actions) {
    const list = byTick.get(a.tick) || [];
    list.push(a);
    byTick.set(a.tick, list);
  }
  const zeroActs = byTick.get(0);
  if (zeroActs) {
    for (const a of zeroActs) sim.applyAction(a);
  }
  while (sim.tick < maxTicks && sim.phase !== 'win' && sim.phase !== 'over') {
    sim.step();
    const tickActs = byTick.get(sim.tick);
    if (tickActs) {
      for (const a of tickActs) sim.applyAction(a);
    }
  }
  return sim.getSummary();
}
