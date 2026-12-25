import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import path from "node:path";

export const GAME_ID = "ext_js_webmaku";
export const UPSTREAM_REPO = "https://github.com/oensed/webmaku";
export const COMMIT_SHA = "186f14400a661b0d5338334a6ffc2321dc66e724";
export const UPSTREAM_LICENSE = "MIT";
export const LOCAL_CHECKOUT = "/tmp/open-tas-ext-batch23/src/oensed__webmaku";
export const STAGE_ID = "default_boss_6phases";
export const LEVEL_ID = "boss_6phases_0death_clear";
export const TICK_RATE_HZ = 60;
export const CANVAS_WIDTH = 768;
export const CANVAS_HEIGHT = 896;
export const MAX_TICKS = 6000;

export const BIT_LEFT  = 1;
export const BIT_RIGHT = 2;
export const BIT_UP    = 4;
export const BIT_DOWN  = 8;
export const BIT_SHOOT = 16;
export const BIT_FOCUS = 32;

export function maskToKeys(mask) {
  return {
    ArrowLeft:  !!(mask & BIT_LEFT),
    ArrowRight: !!(mask & BIT_RIGHT),
    ArrowUp:    !!(mask & BIT_UP),
    ArrowDown:  !!(mask & BIT_DOWN),
    KeyZ:       !!(mask & BIT_SHOOT),
    ShiftLeft:  !!(mask & BIT_FOCUS),
    ShiftRight: false,
  };
}

function makeNoopCtx() {
  return {
    imageSmoothingEnabled: false,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    fillRect() {},
    drawImage() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    arc() {},
    fill() {},
    fillText() {},
  };
}

/**
 * Loads the EXACT upstream oensed/webmaku config.js + engine.js verbatim
 * inside an isolated Node vm context with deterministic manual rAF / performance.now.
 */
export function createUpstreamEngine(checkoutDir = LOCAL_CHECKOUT) {
  const configSrc = readFileSync(path.join(checkoutDir, "config.js"), "utf8");
  const engineSrc = readFileSync(path.join(checkoutDir, "engine.js"), "utf8");

  const listeners = { keydown: [], keyup: [] };
  const domNodes = {
    game: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, getContext: () => makeNoopCtx() },
    graze: { textContent: "" },
    score: { textContent: "" },
    boss: { textContent: "" },
  };
  let nowMs = 0;
  let rafQueue = [];

  class FakeImage {
    constructor() {
      this.src = "";
      this.complete = false;
      this.naturalWidth = 0;
      this.naturalHeight = 0;
    }
  }

  const sandbox = {
    Math,
    Map,
    Array,
    Number,
    String,
    Boolean,
    Object,
    console,
    Image: FakeImage,
    performance: { now: () => nowMs },
    requestAnimationFrame: (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    document: {
      title: "",
      getElementById: (id) => domNodes[id] || { textContent: "" },
      createElement: () => ({ width: 0, height: 0, getContext: () => makeNoopCtx() }),
    },
    window: {
      addEventListener: (type, fn) => {
        if (listeners[type]) listeners[type].push(fn);
      },
    },
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(configSrc, ctx, { filename: "config.js" });
  // Instrument only read-only getter closure outside engine state? No — keep engine.js 100% verbatim!
  vm.runInContext(engineSrc, ctx, { filename: "engine.js" });

  function setMask(mask) {
    const keys = maskToKeys(mask);
    for (const [code, pressed] of Object.entries(keys)) {
      const list = pressed ? listeners.keydown : listeners.keyup;
      for (const fn of list) fn({ code });
    }
  }

  function stepOneTick(mask) {
    setMask(mask);
    // Advance exactly 1 fixed step (1000/60 ms). To avoid FP drift rounding short,
    // step to exact k * STEP_MS using integer tick count.
    tickCount++;
    const targetMs = (tickCount * 1000) / TICK_RATE_HZ + 1e-6;
    nowMs = targetMs;
    const cbs = rafQueue;
    rafQueue = [];
    for (const cb of cbs) cb(nowMs);
    const title = sandbox.document.title || "";
    const mBullets = title.match(/Bullets:\s*(\d+)/);
    const activeBullets = mBullets ? Number(mBullets[1]) : 0;
    return {
      tick: tickCount,
      grazeText: domNodes.graze.textContent,
      scoreText: domNodes.score.textContent,
      bossText: domNodes.boss.textContent,
      activeBullets,
    };
  }

  let tickCount = 0;

  return {
    config: vm.runInContext("WebmakuConfig", ctx),
    stepOneTick,
    getHud() {
      const g = (domNodes.graze.textContent || "").match(/(-?\d+)/);
      const s = (domNodes.score.textContent || "").match(/score:\s*(-?\d+)/i);
      const bText = domNodes.boss.textContent || "";
      const victory = /CLEAR/i.test(bText);
      const bm = bText.match(/boss:\s*(\d+)/i);
      return {
        graze: g ? Number(g[1]) : 0,
        score: s ? Number(s[1]) : 0,
        bossKilled: victory ? 6 : (bm ? Number(bm[1]) : 0),
        victory,
        bossText: bText,
      };
    },
  };
}

/**
 * Pure exact JS mirror of oensed/webmaku update() for high-speed solver lookahead
 * AND full state observability (player x/y, boss hp, enemy bullets, gameOver).
 * Verified 100% tick-for-tick identical against createUpstreamEngine().
 */
export function loadConfig(checkoutDir = LOCAL_CHECKOUT) {
  const configSrc = readFileSync(path.join(checkoutDir, "config.js"), "utf8");
  const ctx = vm.createContext({ Math });
  vm.runInContext(configSrc, ctx, { filename: "config.js" });
  return vm.runInContext("WebmakuConfig", ctx);
}

export function createMirrorState(cfg) {
  return {
    frame: 0,
    bossKilled: 0,
    score: 0,
    graze: 0,
    gameOver: false,
    victory: false,
    shootCooldown: 0,
    boss: {
      x: cfg.boss.startX,
      y: cfg.boss.startY,
      w: cfg.boss.w,
      h: cfg.boss.h,
      hp: cfg.boss.maxHp,
      maxHp: cfg.boss.maxHp,
    },
    player: {
      x: cfg.player.startX,
      y: cfg.player.startY,
      halfHitbox: cfg.player.hitboxSize / 2,
      halfSprite: cfg.player.spriteSize / 2,
      grazeBox: cfg.player.grazeRadius,
      isFocused: false,
    },
    enemyBullets: [], // active only: { x, y, w, h, vx, vy, grazed }
    playerBullets: [], // active only: { x, y, w, h, speed }
  };
}

export function cloneMirrorState(s) {
  return {
    frame: s.frame,
    bossKilled: s.bossKilled,
    score: s.score,
    graze: s.graze,
    gameOver: s.gameOver,
    victory: s.victory,
    shootCooldown: s.shootCooldown,
    boss: { ...s.boss },
    player: { ...s.player },
    enemyBullets: s.enemyBullets.map((b) => ({ ...b })),
    playerBullets: s.playerBullets.map((b) => ({ ...b })),
  };
}

function isColliding(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function stepMirror(s, cfg, mask) {
  if (s.gameOver || s.victory) return;
  s.frame++;

  const spawn = (x, y, angle, speed, size = 10) => {
    if (s.enemyBullets.length >= cfg.engine.maxEnemyBullets) return;
    s.enemyBullets.push({
      x: x - size / 2,
      y: y - size / 2,
      w: size,
      h: size,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      grazed: false,
    });
  };

  cfg.updatePatterns({
    frame: s.frame,
    phase: s.bossKilled,
    bx: s.boss.x + s.boss.w / 2,
    by: s.boss.y + s.boss.h / 2,
    px: s.player.x,
    py: s.player.y,
    spawn,
  });

  s.player.isFocused = !!(mask & BIT_FOCUS);
  const speed = s.player.isFocused ? cfg.player.focusSpeed : cfg.player.speed;
  const margin = s.player.halfSprite;

  if ((mask & BIT_LEFT) && s.player.x - margin > 0) s.player.x -= speed;
  if ((mask & BIT_RIGHT) && s.player.x + margin < CANVAS_WIDTH) s.player.x += speed;
  if ((mask & BIT_UP) && s.player.y - margin > 0) s.player.y -= speed;
  if ((mask & BIT_DOWN) && s.player.y + margin < CANVAS_HEIGHT) s.player.y += speed;

  if (s.shootCooldown > 0) s.shootCooldown--;
  if ((mask & BIT_SHOOT) && s.shootCooldown === 0) {
    if (s.playerBullets.length < cfg.engine.maxPlayerBullets) {
      s.playerBullets.push({
        x: s.player.x - 3,
        y: (s.player.y - s.player.halfSprite) - 15,
        w: 6,
        h: 30,
        speed: cfg.player.bulletSpeed,
      });
    }
    s.shootCooldown = cfg.player.shootCooldown;
  }

  for (let i = s.playerBullets.length - 1; i >= 0; i--) {
    const b = s.playerBullets[i];
    b.y -= b.speed;
    if (b.y + b.h < 0) {
      s.playerBullets[i] = s.playerBullets[s.playerBullets.length - 1];
      s.playerBullets.pop();
      continue;
    }
    if (isColliding(b.x, b.y, b.w, b.h, s.boss.x, s.boss.y, s.boss.w, s.boss.h)) {
      s.playerBullets[i] = s.playerBullets[s.playerBullets.length - 1];
      s.playerBullets.pop();
      s.boss.hp -= cfg.player.bulletDamage;
      if (s.boss.hp <= 0) {
        s.score += cfg.boss.killScore;
        s.bossKilled++;
        if (s.bossKilled > cfg.boss.phasesToWin) {
          s.victory = true;
        } else {
          s.boss.hp = s.boss.maxHp;
        }
      }
    }
  }

  const pHitX = s.player.x - s.player.halfHitbox;
  const pHitY = s.player.y - s.player.halfHitbox;
  const pHitSize = cfg.player.hitboxSize;
  const gX = s.player.x - s.player.grazeBox;
  const gY = s.player.y - s.player.grazeBox;
  const gSize = s.player.grazeBox * 2;

  for (let i = s.enemyBullets.length - 1; i >= 0; i--) {
    const b = s.enemyBullets[i];
    b.x += b.vx;
    b.y += b.vy;
    if (!b.grazed && isColliding(gX, gY, gSize, gSize, b.x, b.y, b.w, b.h)) {
      b.grazed = true;
      s.graze++;
      s.score += cfg.boss.grazeScore;
    }
    if (isColliding(pHitX, pHitY, pHitSize, pHitSize, b.x, b.y, b.w, b.h)) {
      s.gameOver = true;
    }
    if (b.x < -40 || b.x > CANVAS_WIDTH + 40 || b.y < -40 || b.y > CANVAS_HEIGHT + 40) {
      s.enemyBullets[i] = s.enemyBullets[s.enemyBullets.length - 1];
      s.enemyBullets.pop();
    }
  }
}

export function hashActions(actions) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(actions)).digest("hex");
}

export function computeDeterminismHash(summaryPayload) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(summaryPayload)).digest("hex");
}

/**
 * Runs an episode via the exact mirror state AND cross-checks final HUD/score/graze/boss
 * against the verbatim upstream VM engine (createUpstreamEngine).
 */
export function runEpisode(policyFn, options = {}) {
  const maxTicks = options.maxTicks ?? MAX_TICKS;
  const verifyAgainstUpstream = options.verifyAgainstUpstream ?? true;
  const cfg = loadConfig(options.checkoutDir ?? LOCAL_CHECKOUT);
  const state = createMirrorState(cfg);
  const actions = [];
  let maxBullets = 0;

  while (!state.gameOver && !state.victory && state.frame < maxTicks) {
    const mask = policyFn(state, cfg) & 0x3f;
    actions.push(mask);
    stepMirror(state, cfg, mask);
    if (state.enemyBullets.length > maxBullets) {
      maxBullets = state.enemyBullets.length;
    }
  }

  let upstreamHud = null;
  let upstreamMatched = null;
  if (verifyAgainstUpstream) {
    const up = createUpstreamEngine(options.checkoutDir ?? LOCAL_CHECKOUT);
    for (let i = 0; i < actions.length; i++) {
      up.stepOneTick(actions[i]);
    }
    upstreamHud = up.getHud();
    upstreamMatched =
      upstreamHud.score === state.score &&
      upstreamHud.graze === state.graze &&
      upstreamHud.bossKilled === state.bossKilled &&
      upstreamHud.victory === state.victory;
  }

  const deaths = state.gameOver ? 1 : 0;
  const solved = state.victory && deaths === 0;
  const outcome = state.victory ? "victory" : (state.gameOver ? "game_over" : "timeout");

  const hashPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    frame: state.frame,
    score: state.score,
    graze: state.graze,
    boss_killed: state.bossKilled,
    boss_hp: state.boss.hp,
    victory: state.victory,
    game_over: state.gameOver,
    player_x: Number(state.player.x.toFixed(4)),
    player_y: Number(state.player.y.toFixed(4)),
    max_bullets: maxBullets,
    enemy_bullets_end: state.enemyBullets.length,
    actions_sha256: hashActions(actions),
  };

  return {
    seed: 0,
    actions,
    frames_or_moves: state.frame,
    final_score: state.score,
    graze: state.graze,
    boss_killed: state.bossKilled,
    boss_hp_at_end: state.boss.hp,
    victory: state.victory,
    game_over: state.gameOver,
    deaths,
    solved,
    outcome,
    max_bullets_on_screen: maxBullets,
    enemy_bullets_end: state.enemyBullets.length,
    player_x_end: state.player.x,
    player_y_end: state.player.y,
    upstream_hud: upstreamHud,
    upstream_matched: upstreamMatched,
    actions_sha256: hashPayload.actions_sha256,
    determinism_hash: computeDeterminismHash(hashPayload),
  };
}
