// Headless deterministic shim for noiron/tower-defense-js (MIT, commit b70ccbbb618a46b796d2a89ea92c4e1e4c28b0c0)
// Fixed timestep 60 Hz, seeded mulberry32 PRNG, zero DOM/Canvas/Date.now/Math.random dependencies.

import crypto from 'node:crypto';

export const WIDTH = 800;
export const HEIGHT = 650;
export const GRID_SIZE = 50;
export const gridNumX = 15;
export const gridNumY = 11;
export const OFFSET_X = 25;
export const OFFSET_Y = 50;
export const FRAMERATE = 60;

export const TOWER_SPECS = {
  BULLET: { cost: 200, range: 3 * GRID_SIZE, damage: 5, shootIntervalTicks: 30, upgradeCost: 120 },
  LASER: { cost: 200, range: 4 * GRID_SIZE, damage: 0.1, shootIntervalTicks: 30, upgradeCost: 120 },
  FIRE: { cost: 400, range: 3 * GRID_SIZE, damage: 0.05, shootIntervalTicks: 1, upgradeCost: 240 },
  SLOW: { cost: 600, range: 2.5 * GRID_SIZE, damage: 0, shootIntervalTicks: 1, upgradeCost: 360 },
  BLOCK: { cost: 50, range: 0, damage: 0, shootIntervalTicks: 0, upgradeCost: 0 },
};

export const ENEMY_CFG = {
  a: { radius: 10, speed: 1, health: 20, value: 20, damage: 5 },
  b: { radius: 8, speed: 1.5, health: 16, value: 20, damage: 5 },
  c: { radius: 6, speed: 2, health: 12, value: 20, damage: 5 },
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function index2Px(col, row) {
  return {
    x: col * GRID_SIZE + GRID_SIZE * 0.5 + OFFSET_X,
    y: row * GRID_SIZE + GRID_SIZE * 0.5 + OFFSET_Y,
  };
}

export function px2Index(x, y) {
  return {
    col: Math.floor((x - OFFSET_X) / GRID_SIZE),
    row: Math.floor((y - OFFSET_Y) / GRID_SIZE),
  };
}

export function calcDist(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}

// Bit-for-bit identical BFS traversal order to upstream src/utils/BreadthFirstSearch.js
// Neighbor order: [x+1, y], [x, y-1], [x-1, y], [x, y+1]
export function computeBfs(coord, endPoint, extraWall = null) {
  const w = gridNumX;
  const h = gridNumY;
  const visited = new Uint8Array(w * h);
  const cameFromX = new Int8Array(w * h).fill(-1);
  const cameFromY = new Int8Array(w * h).fill(-1);
  const dist = new Int16Array(w * h).fill(-1);

  const ex = endPoint[0];
  const ey = endPoint[1];
  const startIdx = ex * h + ey;
  visited[startIdx] = 1;
  dist[startIdx] = 0;

  const qx = new Int8Array(w * h);
  const qy = new Int8Array(w * h);
  let head = 0;
  let tail = 0;
  qx[tail] = ex;
  qy[tail] = ey;
  tail++;

  const dirs = [
    [1, 0],
    [0, -1],
    [-1, 0],
    [0, 1],
  ];

  while (head < tail) {
    const cx = qx[head];
    const cy = qy[head];
    head++;
    const cd = dist[cx * h + cy];

    for (let d = 0; d < 4; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      if (extraWall && nx === extraWall[0] && ny === extraWall[1]) continue;
      const cell = coord[nx][ny];
      if (cell === 'B' || cell === 'T') continue;
      const nIdx = nx * h + ny;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      cameFromX[nIdx] = cx;
      cameFromY[nIdx] = cy;
      dist[nIdx] = cd + 1;
      qx[tail] = nx;
      qy[tail] = ny;
      tail++;
    }
  }

  return {
    cameFromX,
    cameFromY,
    dist,
    endX: ex,
    endY: ey,
    findPath(node) {
      let cx = node[0];
      let cy = node[1];
      if (cx < 0 || cx >= w || cy < 0 || cy >= h) return [];
      if (cx === ex && cy === ey) return [[cx, cy]];
      if (cameFromX[cx * h + cy] === -1) return [];
      const path = [[cx, cy]];
      while (cx !== ex || cy !== ey) {
        const idx = cx * h + cy;
        const px = cameFromX[idx];
        const py = cameFromY[idx];
        if (px === -1) return [];
        path.push([px, py]);
        cx = px;
        cy = py;
      }
      return path;
    },
  };
}

function expandOrbitWaypoints(orbit) {
  const pts = [];
  for (let i = 0; i < orbit.length - 1; i++) {
    const [x1, y1] = orbit[i];
    const [x2, y2] = orbit[i + 1];
    const dx = Math.sign(x2 - x1);
    const dy = Math.sign(y2 - y1);
    let x = x1;
    let y = y1;
    while (x !== x2 || y !== y2) {
      pts.push([x, y]);
      x += dx;
      y += dy;
    }
  }
  pts.push([...orbit[orbit.length - 1]]);
  return pts;
}

class WaveState {
  constructor(counts) {
    this.enemyCnt = { a: counts.a || 0, b: counts.b || 0, c: counts.c || 0 };
  }
  waveFinish() {
    return this.enemyCnt.a <= 0 && this.enemyCnt.b <= 0 && this.enemyCnt.c <= 0;
  }
  generateEnemy() {
    for (const key of ['a', 'b', 'c']) {
      if (this.enemyCnt[key] > 0) {
        this.enemyCnt[key]--;
        return ENEMY_CFG[key];
      }
    }
    return null;
  }
}

export class TowerDefenseEngine {
  constructor(scenario) {
    this.scenario = scenario;
    this.rng = mulberry32(scenario.rng_seed);
    this.nextId = 1;
    this.tick = 0;

    this.money = scenario.money;
    this.life = scenario.life;
    this.score = 0;
    this.goldSpent = 0;
    this.enemiesKilled = 0;
    this.enemiesLeaked = 0;
    this.enemiesSpawned = 0;
    this.status = 'running'; // 'running' | 'won' | 'gameOver' | 'timeout'

    this.startPoint = [...scenario.orbit[0]];
    this.endPoint = [...scenario.orbit[scenario.orbit.length - 1]];
    this.orbit = scenario.orbit.map((p) => [...p]);
    this.coord = Array.from({ length: gridNumX }, () => Array(gridNumY).fill(''));

    this.towers = [];
    this.enemies = [];
    this.bullets = [];

    this.waveIndex = -1;
    this.wavesCleared = 0;
    this.waves = [];
    this.lastSpawnTick = -9999;
    this.currentPath = [];
    this.bfs = null;

    // Initial preset blocks (e.g. Stage 3 MAP_SETTING)
    for (const [col, row] of scenario.blocks || []) {
      this.coord[col][row] = 'B';
      const { x, y } = index2Px(col, row);
      this.towers.push({
        id: this.nextId++,
        type: 'BLOCK',
        col,
        row,
        x,
        y,
        level: 1,
        range: 0,
        damage: 0,
        cost: TOWER_SPECS.BLOCK.cost,
        upgradeCost: 0,
        lastShootTick: -9999,
        targetId: -1,
        shooting: false,
      });
    }

    // Initial free starting tower (upstream Game.ts places BULLET at [5, 3])
    if (scenario.initialTower) {
      const [col, row] = scenario.initialTower;
      if (this.coord[col][row] === '') {
        this.coord[col][row] = 'T';
        const { x, y } = index2Px(col, row);
        this.towers.push({
          id: this.nextId++,
          type: 'BULLET',
          col,
          row,
          x,
          y,
          level: 1,
          range: TOWER_SPECS.BULLET.range,
          damage: TOWER_SPECS.BULLET.damage,
          cost: TOWER_SPECS.BULLET.cost,
          upgradeCost: TOWER_SPECS.BULLET.upgradeCost,
          lastShootTick: -9999,
          targetId: -1,
          shooting: false,
        });
      }
    }

    if ((scenario.blocks || []).length > 0) {
      this.recomputePath();
    } else {
      // Upstream non-MAP_SETTING uses expanded orbit until first tower placement triggers BFS
      this.currentPath = expandOrbitWaypoints(this.orbit);
      this.markPathCoords();
      this.bfs = computeBfs(this.coord, this.endPoint);
    }

    this.validActions = 0;
    this.invalidActions = 0;
  }

  markPathCoords() {
    for (let i = 0; i < gridNumX; i++) {
      for (let j = 0; j < gridNumY; j++) {
        if (this.coord[i][j] === 'P') this.coord[i][j] = '';
      }
    }
    for (const [x, y] of this.currentPath) {
      if (x >= 0 && x < gridNumX && y >= 0 && y < gridNumY) {
        if (this.coord[x][y] === '') this.coord[x][y] = 'P';
      }
    }
  }

  recomputePath() {
    this.bfs = computeBfs(this.coord, this.endPoint);
    const p = this.bfs.findPath(this.startPoint);
    this.currentPath = p;
    this.markPathCoords();
  }

  canPlace(col, row, towerType) {
    if (col < 0 || col >= gridNumX || row < 0 || row >= gridNumY) return false;
    if (col === this.startPoint[0] && row === this.startPoint[1]) return false;
    if (col === this.endPoint[0] && row === this.endPoint[1]) return false;
    const cell = this.coord[col][row];
    if (cell === 'T' || cell === 'B') return false;
    const spec = TOWER_SPECS[towerType];
    if (!spec || this.money < spec.cost) return false;

    const testBfs = computeBfs(this.coord, this.endPoint, [col, row]);
    if (testBfs.findPath(this.startPoint).length === 0) return false;
    for (const e of this.enemies) {
      const idx = px2Index(e.x, e.y);
      if (idx.col === this.endPoint[0] && idx.row === this.endPoint[1]) continue;
      if (testBfs.findPath([idx.col, idx.row]).length === 0) return false;
    }
    return true;
  }

  placeTower(col, row, towerType) {
    if (!this.canPlace(col, row, towerType)) {
      this.invalidActions++;
      return false;
    }
    const spec = TOWER_SPECS[towerType];
    this.money -= spec.cost;
    this.goldSpent += spec.cost;
    this.coord[col][row] = towerType === 'BLOCK' ? 'B' : 'T';
    this.recomputePath();

    // Reroute live enemies (upstream createNewTower)
    for (const e of this.enemies) {
      const idx = px2Index(e.x, e.y);
      const np = this.bfs.findPath([idx.col, idx.row]);
      if (np.length > 0) {
        e.path = np;
        e.wp = np.length > 1 ? 1 : 0;
        e.angleFlag = 1;
      }
    }

    const { x, y } = index2Px(col, row);
    this.towers.push({
      id: this.nextId++,
      type: towerType,
      col,
      row,
      x,
      y,
      level: 1,
      range: spec.range,
      damage: spec.damage,
      cost: spec.cost,
      upgradeCost: spec.upgradeCost,
      lastShootTick: this.tick - spec.shootIntervalTicks,
      targetId: -1,
      shooting: false,
    });
    this.validActions++;
    return true;
  }

  upgradeTower(col, row) {
    const t = this.towers.find((tw) => tw.col === col && tw.row === row);
    if (!t || t.type === 'BLOCK' || t.level >= 4) {
      this.invalidActions++;
      return false;
    }
    if (this.money < t.upgradeCost) {
      this.invalidActions++;
      return false;
    }
    this.money -= t.upgradeCost;
    this.goldSpent += t.upgradeCost;
    t.range *= 1.25;
    t.damage *= 1.5;
    t.level++;
    this.validActions++;
    return true;
  }

  sellTower(col, row) {
    const idx = this.towers.findIndex((tw) => tw.col === col && tw.row === row);
    if (idx === -1) {
      this.invalidActions++;
      return false;
    }
    const t = this.towers[idx];
    if (t.type === 'LASER' || t.type === 'SLOW' || t.type === 'FIRE') {
      this.bullets = this.bullets.filter((b) => b.parentId !== t.id);
    }
    this.towers.splice(idx, 1);
    this.coord[col][row] = '';
    this.money += t.cost * 0.5;
    this.recomputePath();
    this.validActions++;
    return true;
  }

  applyAction(action) {
    if (!action) return false;
    if (action.op === 'PLACE') return this.placeTower(action.col, action.row, action.towerType);
    if (action.op === 'UPGRADE') return this.upgradeTower(action.col, action.row);
    if (action.op === 'SELL') return this.sellTower(action.col, action.row);
    return false;
  }

  getEnemyById(id) {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].id === id) return this.enemies[i];
    }
    return null;
  }

  step() {
    if (this.status !== 'running') return;
    this.tick++;

    // Game over check
    if (this.life <= 0) {
      this.status = 'gameOver';
      return;
    }

    // Wave progression
    const totalWaves = this.scenario.totalWaves;
    const allWavesSpawned =
      this.waveIndex === totalWaves - 1 &&
      this.waves[this.waveIndex] &&
      this.waves[this.waveIndex].waveFinish();

    if (
      (this.waves.length === 0 || this.waves[this.waveIndex].waveFinish()) &&
      this.waveIndex + 1 < totalWaves
    ) {
      if (this.waveIndex >= 0 && this.enemies.length === 0) {
        this.wavesCleared = this.waveIndex + 1;
      }
      this.waves.push(new WaveState(this.scenario.waveCounts));
      this.waveIndex++;
    }

    // Spawn enemy
    if (
      this.waveIndex >= 0 &&
      this.waveIndex < totalWaves &&
      !this.waves[this.waveIndex].waveFinish() &&
      this.tick - this.lastSpawnTick >= this.scenario.spawnIntervalTicks
    ) {
      const cfg = this.waves[this.waveIndex].generateEnemy();
      if (cfg) {
        const bp = this.startPoint;
        const jx = (this.rng() - 0.5) * 10;
        const jy = (this.rng() - 0.5) * 10;
        const basePx = index2Px(bp[0], bp[1]);
        const hp = cfg.health * (1 + this.waveIndex * this.scenario.hpScalePerWave);
        this.enemies.push({
          id: this.nextId++,
          x: basePx.x + jx,
          y: basePx.y + jy,
          wp: 0,
          speed: cfg.speed,
          radius: cfg.radius,
          health: hp,
          maxHealth: hp,
          value: cfg.value,
          damage: cfg.damage,
          path: this.currentPath,
          buff: [],
          angle: 0,
          angleFlag: 1,
          dead: false,
          reachDest: false,
        });
        this.enemiesSpawned++;
        this.lastSpawnTick = this.tick;
      }
    }

    // Step enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.path || e.path.length === 0) continue;

      let speed = e.speed;
      if (e.buff.length > 0) {
        for (let bi = e.buff.length - 1; bi >= 0; bi--) {
          const b = e.buff[bi];
          if (b.type === 'deceleration' && b.duration-- > 0) {
            speed *= 1 - b.value;
          }
          if (b.duration <= 0) e.buff.splice(bi, 1);
        }
      }

      const wp = e.path[Math.min(e.wp, e.path.length - 1)];
      const wpPx = index2Px(wp[0], wp[1]);
      const dx = wpPx.x - e.x;
      const dy = wpPx.y - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (e.angleFlag) {
        e.angle = Math.atan2(dy, dx);
        e.angleFlag = 0;
      }
      if (Math.abs(dist) > speed) {
        e.x += Math.cos(e.angle) * speed;
        e.y += Math.sin(e.angle) * speed;
      } else {
        e.x = wpPx.x;
        e.y = wpPx.y;
        if (e.wp + 1 >= e.path.length) {
          e.dead = true;
          e.reachDest = true;
        } else {
          e.wp++;
          e.angleFlag = 1;
        }
      }

      if (e.dead) {
        if (e.reachDest) {
          this.life -= e.damage;
          this.enemiesLeaked++;
        }
        this.enemies.splice(i, 1);
      }
    }

    // Towers find targets & shoot
    for (let ti = 0; ti < this.towers.length; ti++) {
      const t = this.towers[ti];
      if (t.type === 'BLOCK') continue;

      let target = null;
      if (t.targetId !== -1) {
        const prev = this.getEnemyById(t.targetId);
        if (prev && calcDist(prev.x, prev.y, t.x, t.y) < t.range) {
          target = prev;
        }
      }
      if (!target) {
        t.targetId = -1;
        for (let ei = 0; ei < this.enemies.length; ei++) {
          const e = this.enemies[ei];
          if (Math.abs(e.x - t.x) + Math.abs(e.y - t.y) > t.range) continue;
          if (calcDist(e.x, e.y, t.x, t.y) < t.range) {
            target = e;
            t.targetId = e.id;
            break;
          }
        }
      }

      if (target) {
        const ang = Math.atan2(target.y - t.y, target.x - t.x);
        const sx = t.x + Math.cos(ang) * 30;
        const sy = t.y + Math.sin(ang) * 30;

        if (t.type === 'BULLET' && this.tick - t.lastShootTick >= 30) {
          this.bullets.push({
            id: this.nextId++,
            type: 'circle',
            parentId: t.id,
            targetId: target.id,
            x: sx,
            y: sy,
            angle: ang,
            speed: 5,
            range: t.range,
            damage: t.damage,
          });
          t.lastShootTick = this.tick;
        } else if (t.type === 'LASER' && !t.shooting) {
          this.bullets.push({
            id: this.nextId++,
            type: 'laser',
            parentId: t.id,
            targetId: target.id,
            x: sx,
            y: sy,
            damage: t.damage,
          });
          t.shooting = true;
        } else if (t.type === 'SLOW' && !t.shooting) {
          this.bullets.push({
            id: this.nextId++,
            type: 'slow',
            parentId: t.id,
            x: t.x,
            y: t.y,
            minRange: 20,
            maxRange: t.range,
            range: 20,
            life: 300,
            maxLife: 300,
            damage: 0,
          });
          t.shooting = true;
        } else if (t.type === 'FIRE' && !t.shooting) {
          this.bullets.push({
            id: this.nextId++,
            type: 'fire',
            parentId: t.id,
            x: t.x,
            y: t.y,
            minRange: 20,
            maxRange: t.range,
            range: 20,
            life: 300,
            maxLife: 300,
            damage: t.damage,
          });
          t.shooting = true;
        }
      }
    }

    // Detect bullet impacts (matches upstream Game.ts:detectImpact)
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      let impact = false;

      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j];
        let dist;
        if (b.type === 'circle' || b.type === 'slow' || b.type === 'fire') {
          dist = calcDist(b.x, b.y, e.x, e.y);
        } else if (b.type === 'laser') {
          if (b.targetId === e.id) dist = 0;
        }

        if (b.type === 'circle' || b.type === 'laser') {
          if (dist !== undefined && dist <= e.radius + 2) {
            impact = true;
            e.health -= b.damage;
            if (e.health <= 0) {
              this.money += e.value;
              this.score += 100;
              this.enemiesKilled++;
              this.enemies.splice(j, 1);
              j--;
            }
            break;
          }
        } else if (b.type === 'slow') {
          if (dist <= b.range) {
            if (e.buff.every((bf) => bf.source !== b.id)) {
              e.buff.push({ type: 'deceleration', value: 0.35, source: b.id, duration: 10 });
            }
          }
        } else if (b.type === 'fire') {
          if (dist <= b.range) {
            e.health -= b.damage;
            if (e.health <= 0) {
              this.money += e.value;
              this.score += 1;
              this.enemiesKilled++;
              this.enemies.splice(j, 1);
              j--;
            }
          }
        }
      }

      if (b.type === 'laser' || b.type === 'slow' || b.type === 'fire') {
        impact = false;
      }
      if (impact) {
        this.bullets.splice(i, 1);
        i--;
      }
    }

    // Step / prune bullets
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      const parent = this.towers.find((t) => t.id === b.parentId);

      if (b.type === 'circle') {
        const tgt = this.getEnemyById(b.targetId);
        if (tgt) {
          const curDis = calcDist(tgt.x, tgt.y, b.x, b.y);
          if (curDis < b.range) {
            b.angle = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          }
        }
        b.x += Math.cos(b.angle) * b.speed;
        b.y += Math.sin(b.angle) * b.speed;
        if (b.x < 0 || b.y < 0 || b.x > WIDTH || b.y > HEIGHT) {
          this.bullets.splice(i, 1);
          i--;
        }
      } else if (b.type === 'laser') {
        if (!parent || parent.targetId !== b.targetId || !this.getEnemyById(b.targetId)) {
          if (parent) parent.shooting = false;
          this.bullets.splice(i, 1);
          i--;
        }
      } else if (b.type === 'slow' || b.type === 'fire') {
        if (b.life <= 0) {
          if (parent) parent.shooting = false;
          this.bullets.splice(i, 1);
          i--;
        } else {
          const timePassed = b.maxLife - b.life;
          b.range = b.minRange + (Math.min(100, timePassed) * (b.maxRange - b.minRange)) / 100;
          b.life--;
        }
      }
    }

    if (this.life <= 0) {
      this.life = 0;
      this.status = 'gameOver';
      return;
    }

    // Check victory
    if (allWavesSpawned && this.enemies.length === 0) {
      this.wavesCleared = totalWaves;
      this.status = 'won';
      return;
    }

    // Track completed waves count continuously
    if (this.waveIndex >= 0 && this.enemies.length === 0 && this.waves[this.waveIndex].waveFinish()) {
      this.wavesCleared = this.waveIndex + 1;
    }

    if (this.tick >= this.scenario.maxTicks) {
      this.status = 'timeout';
    }
  }

  getStateHash() {
    const payload = {
      status: this.status,
      tick: this.tick,
      money: Math.round(this.money * 1000) / 1000,
      life: Math.round(this.life * 1000) / 1000,
      score: this.score,
      goldSpent: this.goldSpent,
      wavesCleared: this.wavesCleared,
      enemiesKilled: this.enemiesKilled,
      enemiesLeaked: this.enemiesLeaked,
      enemiesSpawned: this.enemiesSpawned,
      pathLen: this.currentPath.length,
      towers: this.towers.map((t) => [t.col, t.row, t.type, t.level]),
      remainingEnemies: this.enemies.map((e) => [
        Math.round(e.x * 100),
        Math.round(e.y * 100),
        Math.round(e.health * 100),
      ]),
    };
    const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return `sha256:${digest}`;
  }

  getSummary() {
    return {
      status: this.status,
      solved: this.status === 'won' && this.life > 0,
      waves_cleared: this.wavesCleared,
      total_waves: this.scenario.totalWaves,
      lives_remaining: this.life,
      starting_life: this.scenario.life,
      gold_spent: this.goldSpent,
      money_remaining: this.money,
      score: this.score,
      enemies_killed: this.enemiesKilled,
      enemies_leaked: this.enemiesLeaked,
      enemies_spawned: this.enemiesSpawned,
      final_path_length: this.currentPath.length,
      towers_count: this.towers.length,
      valid_actions: this.validActions,
      invalid_actions: this.invalidActions,
      ticks: this.tick,
      state_sha256: this.getStateHash(),
    };
  }
}

export function replayActions(scenario, actions) {
  const engine = new TowerDefenseEngine(scenario);
  let ai = 0;
  while (engine.status === 'running') {
    while (ai < actions.length && actions[ai].tick === engine.tick) {
      engine.applyAction(actions[ai]);
      ai++;
    }
    engine.step();
  }
  return engine.getSummary();
}
