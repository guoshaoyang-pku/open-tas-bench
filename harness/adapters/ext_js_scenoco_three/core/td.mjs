import { createRng } from './rng.mjs';

// Faithful headless port of RomaRogov/scenoco-three examples/td (meadow, commit b3e893a7)
export const TOWERS = {
  archer: {
    magic: false,
    flight: 'lob',
    speed: 17,
    levels: [
      { damage: 11, rate: 1.3, range: 6.5, cost: 70 },
      { damage: 18, rate: 1.55, range: 7, cost: 60 },
      { damage: 28, rate: 1.85, range: 7.6, cost: 100 },
    ],
  },
  cannon: {
    magic: false,
    flight: 'lob',
    speed: 9,
    levels: [
      { damage: 28, rate: 0.5, range: 6.2, cost: 120, splash: 1.7 },
      { damage: 46, rate: 0.55, range: 6.6, cost: 95, splash: 1.9 },
      { damage: 70, rate: 0.62, range: 7.1, cost: 145, splash: 2.2 },
    ],
  },
  mage: {
    magic: true,
    flight: 'homing',
    speed: 10,
    levels: [
      { damage: 30, rate: 0.75, range: 6, cost: 110 },
      { damage: 52, rate: 0.82, range: 6.5, cost: 95 },
      { damage: 84, rate: 0.92, range: 7, cost: 145 },
    ],
  },
  frost: {
    magic: true,
    flight: 'homing',
    speed: 13,
    levels: [
      { damage: 5, rate: 1, range: 5.6, cost: 90, slow: 0.55, slowFor: 1.5 },
      { damage: 9, rate: 1.1, range: 6.1, cost: 70, slow: 0.48, slowFor: 1.8 },
      { damage: 15, rate: 1.25, range: 6.6, cost: 110, slow: 0.4, slowFor: 2.2, splash: 1.1 },
    ],
  },
};

export const ENEMIES = {
  goblin: { hp: 46, speed: 2.1, gold: 6, armor: 0, lives: 1 },
  wolf: { hp: 34, speed: 3.5, gold: 6, armor: 0, lives: 1 },
  orc: { hp: 175, speed: 1.35, gold: 14, armor: 0.35, lives: 2 },
  troll: { hp: 950, speed: 0.95, gold: 80, armor: 0.45, lives: 4 },
};

export const REFUND = 0.7;

export const MEADOW = {
  gold: 260,
  lives: 20,
  toughness: 1,
  growth: 0.08,
  breather: 14,
  pathRaw: [[0, -130], [-30, -95], [-38, -60], [0, -40], [35, -20], [30, 15], [-20, 30], [-35, 62], [0, 88], [0, 112]],
  pads: [
    [-1.06, -26.49], [-7.92, -29.00], [-5.34, -20.65], [-12.67, -20.76], [-11.89, -12.48],
    [-3.45, -14.90], [-3.07, -7.67], [4.31, -11.84], [4.23, -4.59], [10.38, -8.43],
    [12.89, -0.72], [9.47, 6.51], [5.332, 1.985], [2.56, 9.02], [-4.35, 3.41],
    [-3.42, 10.55], [-10.23, 8.09], [-12.14, 15.93], [-6.40, 21.86], [-0.90, 17.01], [3.88, 24.24],
  ],
  waves: [
    [{ kind: 'goblin', count: 8, gap: 1.2, at: 0 }],
    [{ kind: 'goblin', count: 12, gap: 0.9, at: 0 }],
    [{ kind: 'wolf', count: 8, gap: 0.8, at: 0 }, { kind: 'goblin', count: 6, gap: 1, at: 4 }],
    [{ kind: 'orc', count: 3, gap: 2.4, at: 0 }, { kind: 'goblin', count: 10, gap: 0.8, at: 2 }],
    [{ kind: 'wolf', count: 14, gap: 0.6, at: 0 }],
    [{ kind: 'orc', count: 6, gap: 1.6, at: 0 }, { kind: 'goblin', count: 12, gap: 0.7, at: 3 }],
    [{ kind: 'wolf', count: 10, gap: 0.5, at: 0 }, { kind: 'orc', count: 6, gap: 1.4, at: 5 }],
    [{ kind: 'troll', count: 1, gap: 1, at: 0 }, { kind: 'goblin', count: 16, gap: 0.6, at: 2 }, { kind: 'orc', count: 4, gap: 1.6, at: 8 }],
  ],
};

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildMeadowPath() {
  const k = MEADOW.pathRaw.map(([x, z]) => [x * 0.25, z * 0.25]);
  const n = k.length;
  const samples = 240;
  const pts = [];
  let len = 0;
  for (let i = 0; i <= samples; i++) {
    const u = (i / samples) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(u));
    const t = u - seg;
    const p0 = k[Math.max(0, seg - 1)];
    const p1 = k[seg];
    const p2 = k[seg + 1];
    const p3 = k[Math.min(n - 1, seg + 2)];
    const x = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
    const z = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
    if (i > 0) len += Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z);
    pts.push({ x, z, d: len });
  }
  return { pts, length: len };
}

export const MEADOW_PATH = buildMeadowPath();

export function pathAt(dist) {
  const pts = MEADOW_PATH.pts;
  const d = Math.max(0, Math.min(MEADOW_PATH.length, dist));
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].d <= d) lo = mid;
    else hi = mid - 1;
  }
  const p = pts[lo];
  const next = pts[Math.min(pts.length - 1, lo + 1)];
  const span = next.d - p.d;
  const t = span > 1e-6 ? (d - p.d) / span : 0;
  return { x: p.x + (next.x - p.x) * t, z: p.z + (next.z - p.z) * t };
}

export const TD_CONST = {
  tickRateHz: 30,
  dt: 1 / 30,
};

export class TdSim {
  constructor(seed = 42) {
    this.seed = seed;
    this.rng = createRng(seed);
    this.frame = 0;
    this.time = 0;
    this.gold = MEADOW.gold;
    this.lives = MEADOW.lives;
    this.phase = 'ready';
    this.wave = 0;
    this.countdown = 0;
    this.spawns = [];
    this.waveGatePaid = [];
    this.enemies = [];
    this.nextEnemyId = 1;
    this.towers = [];
    this.projectiles = [];
    this.kills = 0;
    this.damageDealt = 0;
    this.goldEarnedTotal = MEADOW.gold;
    this.endReason = null;
    this.towersByPad = new Array(MEADOW.pads.length).fill(null);
  }

  getEarlyBonus() {
    return Math.max(0, Math.ceil(this.countdown * 1.5));
  }

  callWave(early) {
    if (this.wave >= MEADOW.waves.length || this.phase === 'won' || this.phase === 'lost') return false;
    if (early && this.phase === 'between') {
      const b = this.getEarlyBonus();
      this.gold += b;
      this.goldEarnedTotal += b;
    }
    const idx = this.wave++;
    this.phase = 'spawning';
    const toughness = MEADOW.toughness * (1 + MEADOW.growth * idx);
    const groups = MEADOW.waves[idx];
    let lastTime = this.time;
    for (const grp of groups) {
      for (let i = 0; i < grp.count; i++) {
        const at = this.time + grp.at + i * grp.gap;
        if (at > lastTime) lastTime = at;
        this.spawns.push({
          time: at,
          kind: grp.kind,
          toughness,
          waveIdx: idx,
          lane: (this.rng() - 0.5) * 0.9,
        });
      }
    }
    this.spawns.sort((a, b) => a.time - b.time);
    this.waveGatePaid[idx] = { paid: false, endTime: lastTime };
    return true;
  }

  buildTower(padIdx, kind) {
    if (padIdx < 0 || padIdx >= MEADOW.pads.length) return false;
    if (this.towersByPad[padIdx]) return false;
    const spec = TOWERS[kind];
    if (!spec) return false;
    const cost = spec.levels[0].cost;
    if (this.gold < cost) return false;
    this.gold -= cost;
    const [x, z] = MEADOW.pads[padIdx];
    const t = { padIdx, kind, level: 1, invested: cost, x, z, cooldown: 0.4 };
    this.towersByPad[padIdx] = t;
    this.towers.push(t);
    return true;
  }

  upgradeTower(padIdx) {
    const t = this.towersByPad[padIdx];
    if (!t || t.level >= 3) return false;
    const cost = TOWERS[t.kind].levels[t.level].cost;
    if (this.gold < cost) return false;
    this.gold -= cost;
    t.level += 1;
    t.invested += cost;
    return true;
  }

  sellTower(padIdx) {
    const t = this.towersByPad[padIdx];
    if (!t) return false;
    const refund = Math.floor(t.invested * REFUND);
    this.gold += refund;
    this.towersByPad[padIdx] = null;
    this.towers = this.towers.filter((x) => x !== t);
    return true;
  }

  step(cmds = []) {
    if (this.phase === 'won' || this.phase === 'lost') return;
    const dt = TD_CONST.dt;
    this.frame += 1;
    this.time += dt;

    for (const c of cmds) {
      if (c.type === 'build') this.buildTower(c.pad, c.kind);
      else if (c.type === 'upgrade') this.upgradeTower(c.pad);
      else if (c.type === 'sell') this.sellTower(c.pad);
      else if (c.type === 'next_wave' && (this.phase === 'ready' || this.phase === 'between')) this.callWave(true);
    }

    while (this.spawns.length > 0 && this.spawns[0].time <= this.time) {
      const s = this.spawns.shift();
      const spec = ENEMIES[s.kind];
      const hp = Math.round(spec.hp * s.toughness);
      const p = pathAt(0);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: s.kind,
        hp,
        maxHp: hp,
        speed: spec.speed,
        armor: spec.armor,
        gold: spec.gold,
        lives: spec.lives,
        dist: 0,
        x: p.x,
        z: p.z,
        slowFactor: 1,
        slowLeft: 0,
        dead: false,
      });
    }

    for (let i = 0; i < this.wave; i++) {
      const g = this.waveGatePaid[i];
      if (g && !g.paid && this.time >= g.endTime) {
        g.paid = true;
        const bonus = 20 + i * 6;
        this.gold += bonus;
        this.goldEarnedTotal += bonus;
        if (this.phase === 'spawning' && i === this.wave - 1 && this.wave < MEADOW.waves.length) {
          this.phase = 'between';
          this.countdown = MEADOW.breather;
        }
      }
    }

    if (this.phase === 'between') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.callWave(false);
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.slowLeft > 0) {
        e.slowLeft -= dt;
        if (e.slowLeft <= 0) e.slowFactor = 1;
      }
      e.dist += e.speed * e.slowFactor * dt;
      if (e.dist >= MEADOW_PATH.length) {
        e.dead = true;
        this.lives = Math.max(0, this.lives - e.lives);
        if (this.lives <= 0) {
          this.phase = 'lost';
          this.endReason = 'castle_fallen';
          return;
        }
        continue;
      }
      const p = pathAt(e.dist);
      e.x = p.x;
      e.z = p.z;
    }

    for (const t of this.towers) {
      t.cooldown -= dt;
      if (t.cooldown > 0) continue;
      const spec = TOWERS[t.kind];
      const st = spec.levels[t.level - 1];
      let best = null;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - t.x, e.z - t.z) > st.range) continue;
        if (!best || e.dist > best.dist) best = e;
      }
      if (!best) continue;
      t.cooldown = 1 / st.rate;
      const dist = Math.hypot(best.x - t.x, best.z - t.z);
      const dur = Math.max(0.18, dist / spec.speed);
      const tx = spec.flight === 'lob' ? pathAt(best.dist + best.speed * best.slowFactor * dur).x : best.x;
      const tz = spec.flight === 'lob' ? pathAt(best.dist + best.speed * best.slowFactor * dur).z : best.z;
      this.projectiles.push({
        flight: spec.flight,
        speed: spec.speed,
        magic: spec.magic,
        damage: st.damage,
        splash: st.splash ?? 0,
        slow: st.slow ?? 0,
        slowFor: st.slowFor ?? 0,
        targetId: best.id,
        x: t.x,
        z: t.z,
        tx,
        tz,
        timeLeft: dur,
      });
    }

    const keepProj = [];
    for (const pr of this.projectiles) {
      let landed = false;
      if (pr.flight === 'lob') {
        pr.timeLeft -= dt;
        if (pr.timeLeft <= 0) {
          pr.x = pr.tx;
          pr.z = pr.tz;
          landed = true;
        }
      } else {
        const tgt = this.enemies.find((e) => !e.dead && e.id === pr.targetId);
        if (tgt) { pr.tx = tgt.x; pr.tz = tgt.z; }
        const dx = pr.tx - pr.x;
        const dz = pr.tz - pr.z;
        const d = Math.hypot(dx, dz);
        const step = pr.speed * dt;
        if (d <= step) {
          pr.x = pr.tx;
          pr.z = pr.tz;
          landed = true;
        } else {
          pr.x += (dx / d) * step;
          pr.z += (dz / d) * step;
        }
      }
      if (!landed) {
        keepProj.push(pr);
        continue;
      }
      const strike = (e) => {
        if (e.dead) return;
        const dealt = pr.magic ? pr.damage : pr.damage * (1 - e.armor);
        e.hp -= dealt;
        this.damageDealt += dealt;
        if (pr.slow > 0) {
          e.slowFactor = Math.min(e.slowFactor, pr.slow);
          e.slowLeft = Math.max(e.slowLeft, pr.slowFor);
        }
        if (e.hp <= 0) {
          e.dead = true;
          this.kills += 1;
          this.gold += e.gold;
          this.goldEarnedTotal += e.gold;
        }
      };
      if (pr.splash > 0) {
        for (const e of this.enemies) {
          if (!e.dead && Math.hypot(e.x - pr.x, e.z - pr.z) <= pr.splash) strike(e);
        }
      } else {
        const tgt = this.enemies.find((e) => !e.dead && e.id === pr.targetId);
        if (tgt) strike(tgt);
      }
    }
    this.projectiles = keepProj;
    this.enemies = this.enemies.filter((e) => !e.dead);

    if (this.wave >= MEADOW.waves.length && this.spawns.length === 0 && this.enemies.length === 0 && this.lives > 0) {
      this.phase = 'won';
      this.endReason = 'victory';
    }
  }

  score() {
    return (this.phase === 'won' ? 5000 : 0) + this.lives * 250 + this.gold + this.kills * 10;
  }

  snapshot() {
    return {
      frame: this.frame,
      phase: this.phase,
      endReason: this.endReason,
      lives: this.lives,
      gold: this.gold,
      kills: this.kills,
      wave: this.wave,
      score: this.score(),
      towers: this.towers.length,
    };
  }
}
