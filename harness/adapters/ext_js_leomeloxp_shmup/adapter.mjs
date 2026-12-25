import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

export const GAME_ID = "ext_js_leomeloxp_shmup";
export const UPSTREAM_REPO = "https://github.com/leomeloxp/shmup";
export const COMMIT_SHA = "d8355778b566e60c5d5f07459c25740c2d023abf";
export const LICENSE_SPDX = "MIT";
export const WIDTH = 800;
export const HEIGHT = 600;
export const TICK_RATE_HZ = 60;
export const DT_SEC = 1 / TICK_RATE_HZ;
export const DT_MS = 1000 / TICK_RATE_HZ;

// Action bitmask
export const ACT_LEFT = 1;
export const ACT_RIGHT = 2;
export const ACT_UP = 4;
export const ACT_DOWN = 8;
export const ACT_FIRE = 16;

// Sprite frame dimensions verified from upstream preloader.js + assets/*.png
const TEXTURE_DIMS = {
  bullet: { w: 6, h: 6 },
  enemyBullet: { w: 7, h: 7 },
  powerup1: { w: 32, h: 32 },
  greenEnemy: { w: 32, h: 32 },
  whiteEnemy: { w: 32, h: 32 },
  boss: { w: 93, h: 75 },
  explosion: { w: 32, h: 32 },
  player: { w: 64, h: 64 },
  sea: { w: 32, h: 32 },
};

const DEFAULT_UPSTREAM_DIR =
  process.env.SHMUP_UPSTREAM_DIR || "/tmp/open-tas-ext-batch24/leomeloxp-shmup";

function loadUpstreamSources(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const bootSrc = fs.readFileSync(path.join(upstreamDir, "boot.js"), "utf8");
  const gameSrc = fs.readFileSync(path.join(upstreamDir, "game.js"), "utf8");
  return { bootSrc, gameSrc };
}

// Deterministic Mulberry32 PRNG (cloneable via single uint32 state)
class SeededRNG {
  constructor(seed = 42) {
    this.state = seed >>> 0;
  }
  clone() {
    const r = new SeededRNG(0);
    r.state = this.state;
    return r;
  }
  frac() {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  integerInRange(min, max) {
    return min + Math.floor(this.frac() * (max - min + 1));
  }
}

class Signal {
  constructor() {
    this._listeners = [];
  }
  add(fn, ctx) {
    this._listeners.push({ fn, ctx });
  }
  dispatch(...args) {
    for (const l of this._listeners) l.fn.apply(l.ctx, args);
  }
}

class AnimationManager {
  constructor(sprite) {
    this.sprite = sprite;
    this.defs = {};
    this.current = null;
  }
  add(name, frames, fps, loop) {
    this.defs[name] = { name, frames, fps, loop };
  }
  play(name, _fps, _loop, killOnComplete = false) {
    this.current = name;
    if (killOnComplete) {
      // Explosion sprites only need to exist transiently and free their pool slot
      this.sprite._killTimer = 6 / 15;
    }
  }
}

class Body {
  constructor(sprite) {
    this.sprite = sprite;
    this.velocity = { x: 0, y: 0 };
    this.bounce = { x: 0, y: 0 };
    this.collideWorldBounds = false;
    this.width = sprite.width;
    this.height = sprite.height;
    this.offset = { x: 0, y: 0 };
  }
  setSize(w, h, ox = 0, oy = 0) {
    this.width = w;
    this.height = h;
    this.offset.x = ox;
    this.offset.y = oy;
  }
  get left() {
    return this.sprite.x - this.width * 0.5 + this.offset.x;
  }
  get top() {
    return this.sprite.y - this.height * 0.5 + this.offset.y;
  }
  get right() {
    return this.left + this.width;
  }
  get bottom() {
    return this.top + this.height;
  }
}

class Sprite {
  constructor(game, x, y, key) {
    this.game = game;
    this.key = key;
    const dim = TEXTURE_DIMS[key] || { w: 32, h: 32 };
    this.width = dim.w;
    this.height = dim.h;
    this.x = x;
    this.y = y;
    this.anchor = {
      x: 0.5,
      y: 0.5,
      setTo(ax, ay) {
        this.x = ax;
        this.y = ay;
      },
    };
    this.scale = {
      x: 1,
      y: 1,
      setTo(sx, sy) {
        this.x = sx;
        this.y = sy;
      },
    };
    this.rotation = 0;
    this.alive = true;
    this.exists = true;
    this.health = 1;
    this.outOfBoundsKill = false;
    this.checkWorldBounds = false;
    this.reward = 0;
    this.dropRate = 0;
    this.nextShotAt = 0;
    this.speed = 0;
    this.text = "";
    this._killTimer = 0;
    this.body = null;
    this.animations = new AnimationManager(this);
    this.events = { onAnimationComplete: new Signal() };
  }
  enableBody() {
    if (!this.body) this.body = new Body(this);
  }
  kill() {
    this.alive = false;
    this.exists = false;
    return this;
  }
  damage(amount) {
    if (this.alive) {
      this.health -= amount;
      if (this.health <= 0) this.kill();
    }
    return this;
  }
  reset(x, y, health = 1) {
    this.x = x;
    this.y = y;
    this.alive = true;
    this.exists = true;
    this.health = health;
    this.rotation = 0;
    this._killTimer = 0;
    if (this.body) {
      this.body.velocity.x = 0;
      this.body.velocity.y = 0;
    }
    return this;
  }
  play(name, fps, loop, killOnComplete) {
    this.animations.play(name, fps, loop, killOnComplete);
  }
  destroy() {
    this.alive = false;
    this.exists = false;
  }
  autoScroll() {}
}

class Group {
  constructor(game) {
    this.game = game;
    this.children = [];
    this.enableBody = false;
    this.physicsBodyType = 0;
    this.destroyed = false;
  }
  createMultiple(qty, key) {
    for (let i = 0; i < qty; i++) {
      const s = new Sprite(this.game, 0, 0, key);
      s.alive = false;
      s.exists = false;
      if (this.enableBody) s.enableBody();
      this.children.push(s);
    }
  }
  create(x, y, key) {
    const s = new Sprite(this.game, x, y, key);
    if (this.enableBody) s.enableBody();
    this.children.push(s);
    return s;
  }
  setAll(propPath, value) {
    const parts = propPath.split(".");
    for (const c of this.children) {
      let obj = c;
      for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
      obj[parts[parts.length - 1]] = value;
    }
  }
  forEach(fn, ctx) {
    for (const c of this.children) fn.call(ctx, c);
  }
  forEachAlive(fn, ctx) {
    if (this.destroyed) return;
    for (const c of this.children) {
      if (c.alive && c.exists) fn.call(ctx, c);
    }
  }
  getFirstExists(state) {
    for (const c of this.children) {
      if (c.exists === state) return c;
    }
    return null;
  }
  getFirstAlive() {
    for (const c of this.children) {
      if (c.alive) return c;
    }
    return null;
  }
  getTop() {
    return this.children[this.children.length - 1];
  }
  countDead() {
    if (this.destroyed) return 0;
    let n = 0;
    for (const c of this.children) if (!c.alive) n++;
    return n;
  }
  countLiving() {
    if (this.destroyed) return 0;
    let n = 0;
    for (const c of this.children) if (c.alive) n++;
    return n;
  }
  destroy() {
    this.destroyed = true;
    for (const c of this.children) c.destroy();
  }
}

function bodiesOverlap(a, b) {
  if (!a || !b || !a.exists || !b.exists || !a.alive || !b.alive) return false;
  const ab = a.body;
  const bb = b.body;
  if (!ab || !bb) return false;
  return (
    ab.right > bb.left &&
    ab.left < bb.right &&
    ab.bottom > bb.top &&
    ab.top < bb.bottom
  );
}

const arcadePhysics = {
  enable(sprite) {
    sprite.enableBody();
  },
  overlap(a, b, cb, processCb, ctx) {
    const aIsGroup = a instanceof Group;
    const bIsGroup = b instanceof Group;
    if (aIsGroup && bIsGroup) {
      if (a.destroyed || b.destroyed) return false;
      for (const sa of a.children) {
        if (!sa.exists || !sa.alive) continue;
        for (const sb of b.children) {
          if (!sb.exists || !sb.alive) continue;
          if (bodiesOverlap(sa, sb)) {
            if (!processCb || processCb.call(ctx, sa, sb)) {
              cb.call(ctx, sa, sb);
              if (!sa.alive || !sa.exists) break;
            }
          }
        }
      }
      return true;
    }
    if (!aIsGroup && bIsGroup) {
      if (b.destroyed || !a.exists || !a.alive) return false;
      for (const sb of b.children) {
        if (!sb.exists || !sb.alive) continue;
        if (bodiesOverlap(a, sb)) {
          if (!processCb || processCb.call(ctx, a, sb)) {
            cb.call(ctx, a, sb);
            if (!a.alive || !a.exists) break;
          }
        }
      }
      return true;
    }
    return false;
  },
  moveToXY(displayObject, x, y, speed) {
    const angle = Math.atan2(y - displayObject.y, x - displayObject.x);
    displayObject.body.velocity.x = Math.cos(angle) * speed;
    displayObject.body.velocity.y = Math.sin(angle) * speed;
    return angle;
  },
  moveToObject(displayObject, destination, speed) {
    return arcadePhysics.moveToXY(displayObject, destination.x, destination.y, speed);
  },
  velocityFromAngle(angleDeg, speed, point) {
    const rad = (angleDeg * Math.PI) / 180;
    point.x = Math.cos(rad) * speed;
    point.y = Math.sin(rad) * speed;
    return point;
  },
  distanceToPointer() {
    return 0;
  },
  moveToPointer() {},
};

const PhaserStub = {
  Timer: { SECOND: 1000 },
  Physics: { ARCADE: 0 },
  Keyboard: { A: 65, D: 68, W: 87, S: 83, Z: 90, K: 75 },
};

function createUpstreamRuntime(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const { bootSrc, gameSrc } = loadUpstreamSources(upstreamDir);
  const sandbox = {
    Phaser: PhaserStub,
    dataLayer: [],
    Math,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(bootSrc, sandbox, { filename: "boot.js" });
  vm.runInContext(gameSrc, sandbox, { filename: "game.js" });
  return { BasicGame: sandbox.BasicGame, dataLayer: sandbox.dataLayer };
}

const SHARED_RUNTIME = createUpstreamRuntime();

function integrateBody(sprite, dtSec) {
  if (!sprite.exists || !sprite.body) return;
  const b = sprite.body;
  sprite.x += b.velocity.x * dtSec;
  sprite.y += b.velocity.y * dtSec;

  if (b.collideWorldBounds) {
    const minX = b.width * 0.5 - b.offset.x;
    const maxX = WIDTH - b.width * 0.5 - b.offset.x;
    const minY = b.height * 0.5 - b.offset.y;
    const maxY = HEIGHT - b.height * 0.5 - b.offset.y;
    if (sprite.x < minX) {
      sprite.x = minX;
      b.velocity.x = b.bounce.x ? Math.abs(b.velocity.x) * b.bounce.x : 0;
    } else if (sprite.x > maxX) {
      sprite.x = maxX;
      b.velocity.x = b.bounce.x ? -Math.abs(b.velocity.x) * b.bounce.x : 0;
    }
    if (sprite.y < minY) {
      sprite.y = minY;
      b.velocity.y = b.bounce.y ? Math.abs(b.velocity.y) * b.bounce.y : 0;
    } else if (sprite.y > maxY) {
      sprite.y = maxY;
      b.velocity.y = b.bounce.y ? -Math.abs(b.velocity.y) * b.bounce.y : 0;
    }
  } else if (sprite.outOfBoundsKill && sprite.checkWorldBounds) {
    if (
      b.right < 0 ||
      b.left > WIDTH ||
      b.bottom < 0 ||
      b.top > HEIGHT
    ) {
      sprite.kill();
    }
  }
}

export class ShmupSession {
  constructor(seed = 42) {
    this.seed = seed >>> 0;
    this.tick = 0;
    this.deaths = 0;
    this.hitsTaken = 0;
    this.victory = false;
    this.gameOver = false;
    this.maxEnemyBullets = 0;
    this.bossSpawned = false;

    const rnd = new SeededRNG(this.seed);
    const time = { now: 0 };
    const keysDown = new Set();
    const cursors = {
      left: { isDown: false },
      right: { isDown: false },
      up: { isDown: false },
      down: { isDown: false },
    };

    const self = this;
    const gameRef = {
      width: WIDTH,
      height: HEIGHT,
      time,
      rnd,
      physics: { arcade: arcadePhysics, enable: arcadePhysics.enable },
      add: {
        audio: () => ({ play() {} }),
        tileSprite: (x, y, _w, _h, key) => new Sprite(gameRef, x, y, key),
        sprite: (x, y, key) => new Sprite(gameRef, x, y, key),
        group: () => new Group(gameRef),
        text: (x, y, text) => {
          const s = new Sprite(gameRef, x, y, "text");
          s.text = text;
          return s;
        },
      },
      input: {
        keyboard: {
          createCursorKeys: () => cursors,
          isDown: (code) => keysDown.has(code),
        },
        activePointer: { isDown: false },
      },
      state: { start() {} },
    };

    const state = new SHARED_RUNTIME.BasicGame.Game(gameRef);
    state.game = gameRef;
    state.add = gameRef.add;
    state.physics = gameRef.physics;
    state.rnd = rnd;
    state.time = time;
    state.input = gameRef.input;
    state.state = gameRef.state;

    // Wrap playerHit & displayEnd purely to observe deaths/outcome without altering upstream logic
    const origPlayerHit = state.playerHit.bind(state);
    state.playerHit = function (player, enemy) {
      const wasGhost = this.ghostUntil && this.ghostUntil > this.time.now;
      origPlayerHit(player, enemy);
      if (!wasGhost) {
        self.deaths++;
        self.hitsTaken++;
      }
    };

    const origDisplayEnd = state.displayEnd.bind(state);
    state.displayEnd = function (win) {
      const alreadyEnded = this.endText && this.endText.exists;
      origDisplayEnd(win);
      if (!alreadyEnded) {
        if (win) self.victory = true;
        else self.gameOver = true;
      }
    };

    const origSpawnBoss = state.spawnBoss.bind(state);
    state.spawnBoss = function () {
      self.bossSpawned = true;
      origSpawnBoss();
    };

    state.create();
    this.state = state;
    this.gameRef = gameRef;
    this.keysDown = keysDown;
    this.cursors = cursors;
    this.rnd = rnd;
    this.time = time;
  }

  get done() {
    return this.victory || this.gameOver;
  }

  get outcome() {
    if (this.victory) return "clear";
    if (this.gameOver) return "game_over";
    return "timeout";
  }

  step(actionMask) {
    if (this.done) return;

    this.cursors.left.isDown = (actionMask & ACT_LEFT) !== 0;
    this.cursors.right.isDown = (actionMask & ACT_RIGHT) !== 0;
    this.cursors.up.isDown = (actionMask & ACT_UP) !== 0;
    this.cursors.down.isDown = (actionMask & ACT_DOWN) !== 0;
    this.keysDown.clear();
    if ((actionMask & ACT_FIRE) !== 0) this.keysDown.add(PhaserStub.Keyboard.Z);

    const s = this.state;
    s.update();

    if (!this.done) {
      // Integrate bodies (matching Phaser 2 Arcade Physics post-update)
      integrateBody(s.player, DT_SEC);
      if (!s.enemyPool.destroyed) {
        for (const c of s.enemyPool.children) integrateBody(c, DT_SEC);
      }
      if (!s.shooterPool.destroyed) {
        for (const c of s.shooterPool.children) integrateBody(c, DT_SEC);
      }
      if (!s.bossPool.destroyed) {
        for (const c of s.bossPool.children) integrateBody(c, DT_SEC);
      }
      if (!s.bulletPool.destroyed) {
        for (const c of s.bulletPool.children) integrateBody(c, DT_SEC);
      }
      if (!s.enemyBulletPool.destroyed) {
        let aliveEB = 0;
        for (const c of s.enemyBulletPool.children) {
          integrateBody(c, DT_SEC);
          if (c.alive && c.exists) aliveEB++;
        }
        if (aliveEB > this.maxEnemyBullets) this.maxEnemyBullets = aliveEB;
      }
      if (!s.powerUpPool.destroyed) {
        for (const c of s.powerUpPool.children) integrateBody(c, DT_SEC);
      }
      if (!s.explosionPool.destroyed) {
        for (const c of s.explosionPool.children) {
          if (c.exists) {
            integrateBody(c, DT_SEC);
            c._killTimer -= DT_SEC;
            if (c._killTimer <= 0) c.kill();
          }
        }
      }
    }

    this.tick++;
    this.time.now = this.tick * DT_MS;
  }

  getSnapshot() {
    const s = this.state;
    return {
      tick: this.tick,
      time_ms: Number(this.time.now.toFixed(3)),
      score: s.score,
      killCount: s.killCount || 0,
      weaponLevel: s.weaponLevel,
      livesLeft: s.lives.countLiving(),
      deaths: this.deaths,
      victory: this.victory,
      gameOver: this.gameOver,
      outcome: this.outcome,
      playerX: Number(s.player.x.toFixed(3)),
      playerY: Number(s.player.y.toFixed(3)),
      bossSpawned: this.bossSpawned,
      bossAlive: s.boss.alive && !s.bossPool.destroyed,
      bossApproaching: s.bossApproaching,
      bossHp: s.boss.alive ? s.boss.health : 0,
      maxEnemyBullets: this.maxEnemyBullets,
      enemyBulletsNow: s.enemyBulletPool.destroyed ? 0 : s.enemyBulletPool.countLiving(),
    };
  }

  hashState() {
    const s = this.state;
    const h = crypto.createHash("sha256");
    const round = (v) => (Number.isFinite(v) ? v.toFixed(4) : "NaN");
    h.update(
      `${this.seed}|${this.tick}|${s.score}|${s.killCount || 0}|${s.weaponLevel}|${this.deaths}|${s.lives.countLiving()}|${this.victory ? 1 : 0}|${this.gameOver ? 1 : 0}|${this.rnd.state}|${round(s.player.x)},${round(s.player.y)}|${s.boss.alive ? s.boss.health : 0},${round(s.boss.x)},${round(s.boss.y)}|${s.nextEnemyAt.toFixed(3)},${s.nextShooterAt.toFixed(3)},${s.nextShotAt.toFixed(3)}|`
    );
    const dumpPool = (pool) => {
      if (pool.destroyed) return "X;";
      let out = "";
      for (const c of pool.children) {
        if (c.alive && c.exists) {
          out += `${round(c.x)},${round(c.y)},${round(c.body.velocity.x)},${round(c.body.velocity.y)},${c.health}|`;
        }
      }
      return out + ";";
    };
    h.update(dumpPool(s.enemyPool));
    h.update(dumpPool(s.shooterPool));
    h.update(dumpPool(s.bulletPool));
    h.update(dumpPool(s.enemyBulletPool));
    h.update(dumpPool(s.powerUpPool));
    return "sha256:" + h.digest("hex");
  }

  clone() {
    // Fast exact deep clone for lookahead / backtracking in solver
    const c = Object.create(ShmupSession.prototype);
    c.seed = this.seed;
    c.tick = this.tick;
    c.deaths = this.deaths;
    c.hitsTaken = this.hitsTaken;
    c.victory = this.victory;
    c.gameOver = this.gameOver;
    c.maxEnemyBullets = this.maxEnemyBullets;
    c.bossSpawned = this.bossSpawned;
    c.rnd = this.rnd.clone();
    c.time = { now: this.time.now };
    c.keysDown = new Set(this.keysDown);
    c.cursors = {
      left: { isDown: this.cursors.left.isDown },
      right: { isDown: this.cursors.right.isDown },
      up: { isDown: this.cursors.up.isDown },
      down: { isDown: this.cursors.down.isDown },
    };

    const cloneSprite = (src, gameRef) => {
      const dst = Object.create(Sprite.prototype);
      dst.game = gameRef;
      dst.key = src.key;
      dst.width = src.width;
      dst.height = src.height;
      dst.x = src.x;
      dst.y = src.y;
      dst.anchor = { x: src.anchor.x, y: src.anchor.y, setTo(ax, ay) { this.x = ax; this.y = ay; } };
      dst.scale = { x: src.scale.x, y: src.scale.y, setTo(sx, sy) { this.x = sx; this.y = sy; } };
      dst.rotation = src.rotation;
      dst.alive = src.alive;
      dst.exists = src.exists;
      dst.health = src.health;
      dst.outOfBoundsKill = src.outOfBoundsKill;
      dst.checkWorldBounds = src.checkWorldBounds;
      dst.reward = src.reward;
      dst.dropRate = src.dropRate;
      dst.nextShotAt = src.nextShotAt;
      dst.speed = src.speed;
      dst.text = src.text;
      dst._killTimer = src._killTimer;
      if (src.body) {
        const b = Object.create(Body.prototype);
        b.sprite = dst;
        b.velocity = { x: src.body.velocity.x, y: src.body.velocity.y };
        b.bounce = { x: src.body.bounce.x, y: src.body.bounce.y };
        b.collideWorldBounds = src.body.collideWorldBounds;
        b.width = src.body.width;
        b.height = src.body.height;
        b.offset = { x: src.body.offset.x, y: src.body.offset.y };
        dst.body = b;
      } else {
        dst.body = null;
      }
      dst.animations = { current: src.animations.current, defs: src.animations.defs, play() {} };
      dst.events = src.events;
      return dst;
    };

    const cloneGroup = (src, gameRef) => {
      const dst = Object.create(Group.prototype);
      dst.game = gameRef;
      dst.enableBody = src.enableBody;
      dst.physicsBodyType = src.physicsBodyType;
      dst.destroyed = src.destroyed;
      dst.children = src.children.map((sp) => cloneSprite(sp, gameRef));
      return dst;
    };

    const gameRef = {
      width: WIDTH,
      height: HEIGHT,
      time: c.time,
      rnd: c.rnd,
      physics: { arcade: arcadePhysics, enable: arcadePhysics.enable },
      add: this.gameRef.add,
      input: {
        keyboard: {
          createCursorKeys: () => c.cursors,
          isDown: (code) => c.keysDown.has(code),
        },
        activePointer: { isDown: false },
      },
      state: { start() {} },
    };

    const srcS = this.state;
    const dstS = Object.create(SHARED_RUNTIME.BasicGame.Game.prototype);
    dstS.game = gameRef;
    dstS.add = gameRef.add;
    dstS.physics = gameRef.physics;
    dstS.rnd = c.rnd;
    dstS.time = c.time;
    dstS.input = gameRef.input;
    dstS.state = gameRef.state;
    dstS.cursors = c.cursors;

    dstS.sea = srcS.sea;
    dstS.explosionSFX = srcS.explosionSFX;
    dstS.playerExplosionSFX = srcS.playerExplosionSFX;
    dstS.enemyFireSFX = srcS.enemyFireSFX;
    dstS.playerFireSFX = srcS.playerFireSFX;
    dstS.powerUpSFX = srcS.powerUpSFX;

    dstS.player = cloneSprite(srcS.player, gameRef);
    dstS.weaponLevel = srcS.weaponLevel;
    dstS.enemyPool = cloneGroup(srcS.enemyPool, gameRef);
    dstS.shooterPool = cloneGroup(srcS.shooterPool, gameRef);
    dstS.bossPool = cloneGroup(srcS.bossPool, gameRef);
    dstS.boss = dstS.bossPool.getTop();
    dstS.bossApproaching = srcS.bossApproaching;
    dstS.enemyBulletPool = cloneGroup(srcS.enemyBulletPool, gameRef);
    dstS.bulletPool = cloneGroup(srcS.bulletPool, gameRef);
    dstS.explosionPool = cloneGroup(srcS.explosionPool, gameRef);
    dstS.powerUpPool = cloneGroup(srcS.powerUpPool, gameRef);
    dstS.lives = cloneGroup(srcS.lives, gameRef);

    dstS.nextEnemyAt = srcS.nextEnemyAt;
    dstS.enemyDelay = srcS.enemyDelay;
    dstS.nextShooterAt = srcS.nextShooterAt;
    dstS.shooterDelay = srcS.shooterDelay;
    dstS.nextShotAt = srcS.nextShotAt;
    dstS.shotDelay = srcS.shotDelay;
    dstS.ghostUntil = srcS.ghostUntil;
    dstS.instExpire = srcS.instExpire;
    dstS.showReturn = srcS.showReturn;
    dstS.score = srcS.score;
    dstS.killCount = srcS.killCount;
    dstS.instructions = { exists: srcS.instructions.exists, destroy() { this.exists = false; } };
    dstS.scoreText = { text: srcS.scoreText.text };
    dstS.endText = srcS.endText ? { exists: srcS.endText.exists } : null;
    dstS.returnText = srcS.returnText ? { exists: srcS.returnText.exists } : null;

    const origPlayerHit = dstS.playerHit.bind(dstS);
    dstS.playerHit = function (player, enemy) {
      const wasGhost = this.ghostUntil && this.ghostUntil > this.time.now;
      origPlayerHit(player, enemy);
      if (!wasGhost) {
        c.deaths++;
        c.hitsTaken++;
      }
    };
    const origDisplayEnd = dstS.displayEnd.bind(dstS);
    dstS.displayEnd = function (win) {
      const alreadyEnded = this.endText && this.endText.exists;
      origDisplayEnd(win);
      if (!alreadyEnded) {
        if (win) c.victory = true;
        else c.gameOver = true;
      }
    };
    const origSpawnBoss = dstS.spawnBoss.bind(dstS);
    dstS.spawnBoss = function () {
      c.bossSpawned = true;
      origSpawnBoss();
    };

    c.state = dstS;
    c.gameRef = gameRef;
    return c;
  }
}

export function runReplay(actions, seed = 42, maxTicks = 18000) {
  const session = new ShmupSession(seed);
  const limit = Math.min(actions.length, maxTicks);
  for (let i = 0; i < limit; i++) {
    session.step(actions[i]);
    if (session.done) break;
  }
  return {
    snapshot: session.getSnapshot(),
    determinism_hash: session.hashState(),
    actions_sha256:
      "sha256:" +
      crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex"),
  };
}
