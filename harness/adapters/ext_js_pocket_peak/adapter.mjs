import crypto from "node:crypto";
import {
  BODY,
  BOUNCE,
  COINS,
  COIN_TOTAL,
  ENEMIES,
  FRAGMENTS,
  SPAWN,
  SUMMIT,
  animatePlatforms,
  createBody,
  createPlatforms,
  stepPlayer,
} from "./physics_bundle.mjs";

export const GAME_ID = "ext_js_pocket_peak";
export const COMMIT_SHA = "0a2737c12a6f4b155fb5dbfd4d4cee3d4ca4dc70";
export const TICK_RATE_HZ = 120;
export const STEP = 1 / TICK_RATE_HZ;
export const LEVEL_ID = "pocket_peak_summit_0fall_fast";

const DEG_TO_RAD = Math.PI / 180;
const COS_TAB = new Float64Array(360);
const SIN_TAB = new Float64Array(360);
for (let d = 0; d < 360; d++) {
  COS_TAB[d] = Math.cos(d * DEG_TO_RAD);
  SIN_TAB[d] = Math.sin(d * DEG_TO_RAD);
}

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function createState() {
  return {
    platforms: createPlatforms(),
    player: createBody(SPAWN),
    mode: "playing",
    coinsMask: 0,
    coinsCount: 0,
    fragmentsMask: 0,
    fragmentsCount: 0,
    defeatedMask: 0,
    defeatedCount: 0,
    starVisible: false,
    health: 3,
    elapsed: 0,
    worldTime: 0,
    tick: 0,
    invincible: 0,
    bounceCooldown: 0,
    checkpoint: { ...SPAWN },
    questionUsed: false,
    prevJumpHeld: false,
    falls: 0,
    deaths: 0,
    hits: 0,
    maxY: SPAWN.y,
    bounces: 0,
    jumpsTotal: 0,
    doubleJumpsTotal: 0,
    stomps: 0,
    fragmentTicks: [-1, -1, -1],
  };
}

export function cloneState(s) {
  return {
    platforms: s.platforms.map((p) => ({ ...p })),
    player: {
      position: { ...s.player.position },
      velocity: { ...s.player.velocity },
      grounded: s.player.grounded,
      platformId: s.player.platformId,
      coyote: s.player.coyote,
      jumpBuffer: s.player.jumpBuffer,
      jumps: s.player.jumps,
    },
    mode: s.mode,
    coinsMask: s.coinsMask,
    coinsCount: s.coinsCount,
    fragmentsMask: s.fragmentsMask,
    fragmentsCount: s.fragmentsCount,
    defeatedMask: s.defeatedMask,
    defeatedCount: s.defeatedCount,
    starVisible: s.starVisible,
    health: s.health,
    elapsed: s.elapsed,
    worldTime: s.worldTime,
    tick: s.tick,
    invincible: s.invincible,
    bounceCooldown: s.bounceCooldown,
    checkpoint: { ...s.checkpoint },
    questionUsed: s.questionUsed,
    prevJumpHeld: s.prevJumpHeld,
    falls: s.falls,
    deaths: s.deaths,
    hits: s.hits,
    maxY: s.maxY,
    bounces: s.bounces,
    jumpsTotal: s.jumpsTotal,
    doubleJumpsTotal: s.doubleJumpsTotal,
    stomps: s.stomps,
    fragmentTicks: [s.fragmentTicks[0], s.fragmentTicks[1], s.fragmentTicks[2]],
  };
}

export function encodeAction(a) {
  if (typeof a === "string") return a;
  const move = a.move !== undefined ? a.move : (a.deg !== undefined && a.deg >= 0);
  const j = a.jumpHeld ? 1 : 0;
  const r = a.run ? 1 : 0;
  if (!move) return j ? "J" : "N";
  const deg = ((Math.round(a.deg) % 360) + 360) % 360;
  return `M:${deg}:${j}:${r}`;
}

export function decodeAction(tok) {
  if (tok === "N") return { x: 0, z: 0, jumpHeld: false, run: false };
  if (tok === "J") return { x: 0, z: 0, jumpHeld: true, run: false };
  if (typeof tok === "string" && tok.startsWith("M:")) {
    const parts = tok.split(":");
    const deg = ((parseInt(parts[1], 10) % 360) + 360) % 360;
    return {
      x: COS_TAB[deg],
      z: SIN_TAB[deg],
      jumpHeld: parts[2] === "1",
      run: parts[3] === "1",
    };
  }
  if (tok && typeof tok === "object") {
    if (tok.deg !== undefined && tok.deg >= 0) {
      const deg = ((Math.round(tok.deg) % 360) + 360) % 360;
      return {
        x: COS_TAB[deg],
        z: SIN_TAB[deg],
        jumpHeld: !!tok.jumpHeld,
        run: !!tok.run,
      };
    }
    return {
      x: tok.x || 0,
      z: tok.z || 0,
      jumpHeld: !!tok.jumpHeld,
      run: !!tok.run,
    };
  }
  return { x: 0, z: 0, jumpHeld: false, run: false };
}

function collectCoin(s, i) {
  const bit = 1 << i;
  if (s.coinsMask & bit) return;
  s.coinsMask |= bit;
  s.coinsCount++;
  if (s.coinsCount === COIN_TOTAL) s.health = 3;
}

function respawn(s, hurt) {
  if (hurt) {
    s.deaths++;
    s.health = s.health <= 1 ? 3 : s.health - 1;
  }
  Object.assign(s.player, createBody(s.checkpoint));
  s.player.platformId = s.checkpoint.y > 0 ? "upper" : "home";
  s.invincible = 1.5;
}

export function step(s, action) {
  if (s.mode !== "playing") return s;

  const ctrl = decodeAction(action);
  const jumpPressed = ctrl.jumpHeld && !s.prevJumpHeld;
  s.prevJumpHeld = ctrl.jumpHeld;

  s.worldTime += STEP;
  s.elapsed += STEP;
  s.tick++;

  s.invincible = Math.max(0, s.invincible - STEP);
  s.bounceCooldown = Math.max(0, s.bounceCooldown - STEP);

  const ferry = s.platforms[7]; // id === "ferry"
  const lastFerryX = ferry.x;
  animatePlatforms(s.platforms, s.worldTime);
  if (s.player.platformId === "ferry") {
    s.player.position.x += ferry.x - lastFerryX;
  }

  const previousY = s.player.position.y;
  const events = stepPlayer(
    s.player,
    { x: ctrl.x, z: ctrl.z, jumpPressed, jumpHeld: ctrl.jumpHeld, run: ctrl.run },
    s.platforms,
    STEP
  );

  if (events.jumped) {
    s.jumpsTotal++;
    if (events.doubleJumped) s.doubleJumpsTotal++;
  }
  if (events.bumped === "surprise" && !s.questionUsed) {
    s.questionUsed = true;
    collectCoin(s, 14);
  }

  const p = s.player.position;
  if (p.y > s.maxY) s.maxY = p.y;
  const center = { x: p.x, y: p.y + 0.65, z: p.z };

  for (let i = 0; i < COINS.length; i++) {
    if (s.coinsMask & (1 << i)) continue;
    const c = COINS[i];
    const cy = c.y + Math.sin(s.worldTime * 2.4 + i) * 0.08;
    if (Math.hypot(center.x - c.x, center.y - cy, center.z - c.z) < 0.78) {
      collectCoin(s, i);
    }
  }

  for (let i = 0; i < FRAGMENTS.length; i++) {
    if (s.fragmentsMask & (1 << i)) continue;
    const f = FRAGMENTS[i];
    const fy = f.y + Math.sin(s.worldTime * 2 + i) * 0.13;
    if (Math.hypot(center.x - f.x, center.y - fy, center.z - f.z) < 0.95) {
      s.fragmentsMask |= 1 << i;
      s.fragmentsCount++;
      s.fragmentTicks[i] = s.tick;
      if (i === 2) {
        s.checkpoint = { x: -1.9, y: 4.2, z: -5.7 };
      }
      if (s.fragmentsCount === 3) {
        s.starVisible = true;
      }
    }
  }

  if (
    s.player.grounded &&
    s.bounceCooldown === 0 &&
    Math.hypot(p.x - BOUNCE.x, p.z - BOUNCE.z) < 0.8 &&
    p.y < 0.3
  ) {
    s.player.velocity.y = 15;
    s.player.grounded = false;
    s.player.jumps = 1;
    s.player.coyote = 0;
    s.bounceCooldown = 0.7;
    s.bounces++;
  }

  for (let i = 0; i < ENEMIES.length; i++) {
    if (s.defeatedMask & (1 << i)) continue;
    const cfg = ENEMIES[i];
    const ex = cfg.axis === "x"
      ? cfg.x + Math.sin(s.worldTime * cfg.speed) * cfg.distance
      : cfg.x;
    const ez = cfg.axis === "z"
      ? cfg.z + Math.sin(s.worldTime * cfg.speed) * cfg.distance
      : cfg.z;
    if (
      Math.hypot(p.x - ex, p.z - ez) > 0.68 ||
      p.y > cfg.y + 0.85 ||
      p.y + BODY.height < cfg.y
    ) {
      continue;
    }
    if (s.player.velocity.y < -1 && previousY > cfg.y + 0.52) {
      s.defeatedMask |= 1 << i;
      s.defeatedCount++;
      s.stomps++;
      s.player.velocity.y = 9.5;
      s.player.jumps = 1;
    } else if (s.invincible <= 0) {
      s.hits++;
      s.health--;
      s.invincible = 2;
      const dx = p.x - ex;
      const dz = p.z - ez;
      const length = Math.max(0.1, Math.hypot(dx, dz));
      s.player.velocity.x = (dx / length) * 9;
      s.player.velocity.z = (dz / length) * 9;
      s.player.velocity.y = 7;
      s.player.grounded = false;
      s.player.coyote = 0;
      if (s.health <= 0) respawn(s, true);
    }
  }

  if (p.y < -10) {
    s.falls++;
    respawn(s, true);
  }

  if (s.starVisible && s.fragmentsCount === 3) {
    const sy = SUMMIT.y + Math.sin(s.worldTime * 2) * 0.16;
    if (dist3(center, { x: SUMMIT.x, y: sy, z: SUMMIT.z }) < 1.05) {
      s.mode = "won";
    }
  }

  return s;
}

export function runReplay(actions) {
  const s = createState();
  for (let i = 0; i < actions.length; i++) {
    step(s, actions[i]);
    if (s.mode === "won") break;
  }
  return s;
}

export function hashActions(actions) {
  const h = crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex");
  return `sha256:${h}`;
}

export function stateSummary(s) {
  return {
    mode: s.mode,
    won: s.mode === "won",
    summit_reached: s.mode === "won",
    ticks: s.tick,
    time_s: Number(s.elapsed.toFixed(6)),
    fragments: s.fragmentsCount,
    fragment_ticks: s.fragmentTicks,
    coins: s.coinsCount,
    defeated: s.defeatedCount,
    stomps: s.stomps,
    bounces: s.bounces,
    jumps: s.jumpsTotal,
    double_jumps: s.doubleJumpsTotal,
    falls: s.falls,
    deaths: s.deaths,
    hits: s.hits,
    health: s.health,
    max_y: Number(s.maxY.toFixed(6)),
    final_pos: {
      x: Number(s.player.position.x.toFixed(6)),
      y: Number(s.player.position.y.toFixed(6)),
      z: Number(s.player.position.z.toFixed(6)),
    },
    final_vel: {
      x: Number(s.player.velocity.x.toFixed(6)),
      y: Number(s.player.velocity.y.toFixed(6)),
      z: Number(s.player.velocity.z.toFixed(6)),
    },
  };
}

export function computeDeterminismHash(s, actions) {
  const payload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_RATE_HZ,
    actions_sha256: hashActions(actions),
    tick: s.tick,
    mode: s.mode,
    coinsMask: s.coinsMask,
    fragmentsMask: s.fragmentsMask,
    defeatedMask: s.defeatedMask,
    health: s.health,
    px: s.player.position.x,
    py: s.player.position.y,
    pz: s.player.position.z,
    vx: s.player.velocity.x,
    vy: s.player.velocity.y,
    vz: s.player.velocity.z,
  };
  const h = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  return `sha256:${h}`;
}
