import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

export const UPSTREAM_DIR = '/tmp/open-tas-ext-batch9/bullethell';
export const UPSTREAM_REPO = 'https://github.com/selenebun/bullethell';
export const COMMIT_SHA = '75173f8c37868ac7f30b886da6d28560e8e4418b';
export const GAME_ID = 'ext_js_bullethell';
export const LEVEL_ID = 'level1_clear_0death';
export const TICK_RATE_HZ = 60;
export const MAX_TICKS_BUDGET = 9000;
export const TARGET_LEVEL_INDEX = 1; // Clearing LEVEL[0] ("Level: 1") advances level -> 1

// Action bitmask per tick
export const BTN = {
  LEFT: 1,
  RIGHT: 2,
  UP: 4,
  DOWN: 8,
  FIRE: 16,
  SLOW: 32,
  BOMB: 64,
};

// Exact load order from index.html (excluding p5.min.js)
const SCRIPT_FILES = [
  'scripts/util.js',
  'scripts/template/models.js',
  'scripts/template/bosses.js',
  'scripts/template/bullets.js',
  'scripts/template/enemies.js',
  'scripts/template/items.js',
  'scripts/template/levels.js',
  'scripts/template/particles.js',
  'scripts/template/weapons.js',
  'scripts/class/entity.js',
  'scripts/class/bullet.js',
  'scripts/class/emitter.js',
  'scripts/class/item.js',
  'scripts/class/particle.js',
  'scripts/class/particle_system.js',
  'scripts/class/ship.js',
  'scripts/class/boss.js',
  'scripts/class/enemy.js',
  'scripts/class/player.js',
  'scripts/class/starfield.js',
  'scripts/class/wall.js',
  'scripts/main.js',
];

// Deterministic PRNG (Mulberry32)
function makeRng(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Vec2 {
  constructor(x = 0, y = 0) {
    this.x = Number(x) || 0;
    this.y = Number(y) || 0;
  }
  copy() { return new Vec2(this.x, this.y); }
  set(x = 0, y = 0) {
    if (x && typeof x === 'object') { this.x = x.x; this.y = x.y; }
    else { this.x = x; this.y = y; }
    return this;
  }
  add(x, y) {
    if (x && typeof x === 'object') { this.x += x.x; this.y += x.y; }
    else { this.x += x; this.y += (y || 0); }
    return this;
  }
  sub(x, y) {
    if (x && typeof x === 'object') { this.x -= x.x; this.y -= x.y; }
    else { this.x -= x; this.y -= (y || 0); }
    return this;
  }
  mult(n) { this.x *= n; this.y *= n; return this; }
  div(n) { if (n !== 0) { this.x /= n; this.y /= n; } return this; }
  mag() { return Math.hypot(this.x, this.y); }
  magSq() { return this.x * this.x + this.y * this.y; }
  normalize() {
    const m = this.mag();
    if (m > 0) this.div(m);
    return this;
  }
  setMag(n) { return this.normalize().mult(n); }
  limit(max) {
    const mSq = this.magSq();
    if (mSq > max * max) {
      const m = Math.sqrt(mSq);
      this.x = (this.x / m) * max;
      this.y = (this.y / m) * max;
    }
    return this;
  }
  heading() { return Math.atan2(this.y, this.x); }
  rotate(angleRad) {
    const c = Math.cos(angleRad);
    const s = Math.sin(angleRad);
    const nx = this.x * c - this.y * s;
    const ny = this.x * s + this.y * c;
    this.x = nx;
    this.y = ny;
    return this;
  }
  dist(v) { return Math.hypot(this.x - v.x, this.y - v.y); }
  static mult(v, n) { return new Vec2(v.x * n, v.y * n); }
  static add(a, b) { return new Vec2(a.x + b.x, a.y + b.y); }
  static sub(a, b) { return new Vec2(a.x - b.x, a.y - b.y); }
  static fromAngle(angleRad, length = 1) {
    return new Vec2(length * Math.cos(angleRad), length * Math.sin(angleRad));
  }
  static random2D(rng) {
    const a = (rng ? rng() : Math.random()) * Math.PI * 2;
    return new Vec2(Math.cos(a), Math.sin(a));
  }
}

const cachedSources = SCRIPT_FILES.map((rel) => {
  const abs = path.join(UPSTREAM_DIR, rel);
  return { rel, code: fs.readFileSync(abs, 'utf8') };
});

function noop() {}

function makeColor(...args) {
  return {
    args,
    alpha: 255,
    setAlpha(a) { this.alpha = a; return this; },
    toString() { return `color(${args.join(',')})`; },
  };
}

export function createHeadlessGame(seed = 42) {
  const rng = makeRng(seed);
  const keysDown = new Set();
  const domElements = new Map();
  let angleInDegrees = true;
  let canvasW = 600;
  let canvasH = 750;

  function getEl(id) {
    if (!domElements.has(id)) {
      domElements.set(id, { id, innerHTML: '', style: { color: '', fontWeight: '', display: '' } });
    }
    return domElements.get(id);
  }

  function p5Random(min, max) {
    const r = rng();
    if (min === undefined) return r;
    if (Array.isArray(min)) {
      return min[Math.floor(r * min.length)];
    }
    if (max === undefined) return r * min;
    if (min > max) return rng() * (min - max) + max;
    return r * (max - min) + min;
  }

  function p5Noise(x = 0) {
    // Deterministic smooth-ish pseudo-noise for cosmetic starfield alpha only
    return 0.5 + 0.5 * Math.sin(x * 12.9898);
  }

  class SeededVec2 extends Vec2 { static random2D() { return Vec2.random2D(rng); } }
  const p5Vec = SeededVec2;

  const sandbox = {
    // Constants
    LEFT_ARROW: 37,
    UP_ARROW: 38,
    RIGHT_ARROW: 39,
    DOWN_ARROW: 40,
    CENTER: 'center',
    CORNER: 'corner',
    RADIUS: 'radius',
    DEGREES: 'degrees',
    RADIANS: 'radians',
    CLOSE: 'close',
    PI: Math.PI,
    TWO_PI: Math.PI * 2,
    HALF_PI: Math.PI / 2,
    windowWidth: 1024,
    windowHeight: 900,
    width: canvasW,
    height: canvasH,
    key: '',
    keyCode: 0,
    frameCount: 0,
    deltaTime: 1000 / TICK_RATE_HZ,

    // p5 math & helpers
    p5: { Vector: p5Vec },
    createVector: (x, y) => new Vec2(x, y),
    random: p5Random,
    noise: p5Noise,
    angleMode(m) { angleInDegrees = (m === 'degrees'); },
    radians: (d) => (d * Math.PI) / 180,
    degrees: (r) => (r * 180) / Math.PI,
    sin: (a) => Math.sin(angleInDegrees ? (a * Math.PI) / 180 : a),
    cos: (a) => Math.cos(angleInDegrees ? (a * Math.PI) / 180 : a),
    tan: (a) => Math.tan(angleInDegrees ? (a * Math.PI) / 180 : a),
    atan2: (y, x) => {
      const r = Math.atan2(y, x);
      return angleInDegrees ? (r * 180) / Math.PI : r;
    },
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    lerp: (a, b, t) => a + (b - a) * t,
    constrain: (n, low, high) => Math.max(low, Math.min(high, n)),
    map: (n, start1, stop1, start2, stop2) => ((n - start1) / (stop1 - start1)) * (stop2 - start2) + start2,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sqrt: Math.sqrt,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    sq: (x) => x * x,

    // Input
    keyIsDown: (code) => keysDown.has(code),

    // Canvas & rendering no-ops
    createCanvas(w, h) {
      canvasW = w;
      canvasH = h;
      sandbox.width = w;
      sandbox.height = h;
      return { parent: noop };
    },
    color: makeColor,
    lerpColor: (c1, c2, amt) => c1,
    background: noop,
    fill: noop,
    noFill: noop,
    stroke: noop,
    noStroke: noop,
    strokeWeight: noop,
    rectMode: noop,
    ellipseMode: noop,
    rect: noop,
    ellipse: noop,
    circle: noop,
    line: noop,
    point: noop,
    triangle: noop,
    quad: noop,
    arc: noop,
    beginShape: noop,
    endShape: noop,
    vertex: noop,
    push: noop,
    pop: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    frameRate: () => TICK_RATE_HZ,

    // Minimal DOM stub
    document: {
      getElementById: getEl,
    },
    console,
  };

  const context = vm.createContext(sandbox);
  for (const { rel, code } of cachedSources) {
    vm.runInContext(code, context, { filename: rel });
  }

  // Run upstream setup()
  vm.runInContext('setup()', context);

  // Hook death / enemy kill counters without touching upstream files on disk
  let deaths = 0;
  let enemiesKilled = 0;
  let enemiesSpawned = 0;
  let hits = 0;
  let firstHitTick = null;
  let firstDeathTick = null;
  let lastHp = vm.runInContext('pl.hp', context);
  let lastEnemiesSpawnedCount = 0;

  vm.runInContext(`
    const __origOnDeath = Player.prototype.onDeath;
    Player.prototype.onDeath = function() {
      globalThis.__onPlayerDeath && globalThis.__onPlayerDeath();
    };
    const __origEnemyOnKilled = Enemy.prototype.onKilled;
    Enemy.prototype.onKilled = function() {
      globalThis.__onEnemyKilled && globalThis.__onEnemyKilled();
      return __origEnemyOnKilled.call(this);
    };
    const __origSpawnEnemy = spawnEnemy;
    spawnEnemy = function() {
      globalThis.__onEnemySpawned && globalThis.__onEnemySpawned();
      return __origSpawnEnemy();
    };
  `, context);

  sandbox.__onPlayerDeath = () => {
    deaths += 1;
    if (firstDeathTick === null) firstDeathTick = sandbox.frameCount;
  };
  sandbox.__onEnemyKilled = () => {
    enemiesKilled += 1;
  };
  sandbox.__onEnemySpawned = () => {
    enemiesSpawned += 1;
  };

  let prevSlow = false;
  let prevBomb = false;
  let bombsUsed = 0;
  let slowdownsUsed = 0;
  let shotsHeldTicks = 0;
  let maxBulletsOnScreen = 0;

  function applyMask(mask) {
    keysDown.clear();
    if (mask & BTN.LEFT) keysDown.add(37);
    if (mask & BTN.RIGHT) keysDown.add(39);
    if (mask & BTN.UP) keysDown.add(38);
    if (mask & BTN.DOWN) keysDown.add(40);
    if (mask & BTN.FIRE) {
      keysDown.add(90);
      shotsHeldTicks += 1;
    }

    const slowNow = Boolean(mask & BTN.SLOW);
    if (slowNow && !prevSlow) {
      const before = vm.runInContext('slowTime', context);
      sandbox.key = 'X';
      vm.runInContext('keyPressed()', context);
      const after = vm.runInContext('slowTime', context);
      if (after > before) slowdownsUsed += 1;
    }
    prevSlow = slowNow;

    const bombNow = Boolean(mask & BTN.BOMB);
    if (bombNow && !prevBomb) {
      const before = vm.runInContext('bombs', context);
      sandbox.key = 'C';
      vm.runInContext('keyPressed()', context);
      const after = vm.runInContext('bombs', context);
      if (after < before) bombsUsed += 1;
    }
    prevBomb = bombNow;
  }

  function readState() {
    const s = vm.runInContext(`({
      level,
      score,
      scoreToAdd,
      scoreMult,
      toSpawn,
      toSpawnBoss,
      bossTime,
      bombs,
      slowTime,
      nextSlowdownTime,
      mapHeight: MAP_HEIGHT,
      width,
      player: {
        x: pl.pos.x,
        y: pl.pos.y,
        hp: pl.hp,
        maxHp: pl.maxHp,
        r: pl.r,
        invulnTime: pl.invulnTime,
        dead: pl.dead,
        weapon: pl.weapon,
      },
      enemyCount: enemies.length,
      bulletCount: bullets.length,
      itemCount: items.length,
      hasBoss: Boolean(boss),
      bossHp: boss ? boss.hp : null,
      enemies: enemies.map(e => ({ x: e.pos.x, y: e.pos.y, vx: e.vel.x, vy: e.vel.y, r: e.r, hp: e.hp, type: e.enemyType || 'enemy' })),
      bullets: bullets.filter(b => !b.fromPlayer).map(b => ({ x: b.pos.x, y: b.pos.y, vx: b.vel.x, vy: b.vel.y, r: b.r })),
      items: items.map(it => ({ x: it.pos.x, y: it.pos.y, type: it.type || 'item' })),
    })`, context);
    return {
      ...s,
      deaths,
      hits,
      firstHitTick,
      firstDeathTick,
      enemiesSpawned,
      enemiesKilled,
      bombsUsed,
      slowdownsUsed,
      shotsHeldTicks,
      maxBulletsOnScreen,
      tick: sandbox.frameCount,
    };
  }

  function step(mask = 0) {
    sandbox.frameCount += 1;
    applyMask(mask);
    vm.runInContext('draw()', context);

    const hpNow = vm.runInContext('pl.hp', context);
    if (hpNow < lastHp) {
      hits += (lastHp - hpNow);
      if (firstHitTick === null) firstHitTick = sandbox.frameCount;
    }
    lastHp = hpNow;

    const bCount = vm.runInContext('bullets.length', context);
    if (bCount > maxBulletsOnScreen) maxBulletsOnScreen = bCount;

    const levelNow = vm.runInContext('level', context);
    const scoreNow = vm.runInContext('score', context);
    const scoreToAddNow = vm.runInContext('scoreToAdd', context);
    const plX = vm.runInContext('pl.pos.x', context);
    const plY = vm.runInContext('pl.pos.y', context);
    const enemyCount = vm.runInContext('enemies.length', context);

    return {
      tick: sandbox.frameCount,
      level: levelNow,
      score: scoreNow,
      scoreToAdd: scoreToAddNow,
      hp: hpNow,
      deaths,
      hits,
      px: Math.round(plX * 100) / 100,
      py: Math.round(plY * 100) / 100,
      enemyCount,
      bulletCount: bCount,
    };
  }

  return {
    step,
    readState,
    getTick: () => sandbox.frameCount,
    getDeaths: () => deaths,
    getHits: () => hits,
  };
}

export function runEpisode({ seed = 42, policy, maxTicks = MAX_TICKS_BUDGET, targetLevel = TARGET_LEVEL_INDEX }) {
  const t0 = performance.now();
  const game = createHeadlessGame(seed);
  const actions = [];
  const stateHasher = crypto.createHash('sha256');
  const actionHasher = crypto.createHash('sha256');

  let endReason = 'max_ticks';
  let finalSnap = null;

  for (let tick = 0; tick < maxTicks; tick++) {
    const state = game.readState();
    const action = policy(state, tick) & 0x7f;
    actions.push(action);
    actionHasher.update(`${action},`);

    const snap = game.step(action);
    finalSnap = snap;
    stateHasher.update(
      `${snap.tick}|${snap.level}|${snap.score}|${snap.hp}|${snap.deaths}|${snap.px}|${snap.py}|${snap.enemyCount}|${snap.bulletCount}\n`
    );

    if (snap.deaths > 0) {
      endReason = 'player_death';
      break;
    }
    if (snap.level >= targetLevel) {
      endReason = 'level_cleared';
      break;
    }
  }

  const endState = game.readState();
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));
  const cleared = endState.level >= targetLevel;
  const solved = cleared && endState.deaths === 0;

  return {
    seed,
    solved,
    cleared,
    outcome: cleared ? (endState.deaths === 0 ? 'cleared' : 'cleared_with_deaths') : 'failed',
    end_reason: endReason,
    deaths: endState.deaths,
    hits: endState.hits,
    first_hit_tick: endState.firstHitTick,
    first_death_tick: endState.firstDeathTick,
    level_reached: endState.level + 1,
    lives_remaining: Math.max(0, endState.player.hp),
    bombs_remaining: endState.bombs,
    bombs_used: endState.bombsUsed,
    slowdowns_used: endState.slowdownsUsed,
    enemies_spawned: endState.enemiesSpawned,
    enemies_killed: endState.enemiesKilled,
    enemies_remaining: endState.enemyCount,
    to_spawn_remaining: endState.toSpawn,
    frames_or_moves: actions.length,
    final_score: endState.score + endState.scoreToAdd,
    score_mult: endState.scoreMult,
    max_bullets_on_screen: endState.maxBulletsOnScreen,
    shots_held_ticks: endState.shotsHeldTicks,
    actions,
    actions_sha256: `sha256:${actionHasher.digest('hex')}`,
    determinism_hash: `sha256:${stateHasher.digest('hex')}`,
    elapsed_sec: elapsedSec,
  };
}
