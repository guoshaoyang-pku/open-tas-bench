import crypto from "node:crypto";
import {
  GAME_CONFIG,
  RunController,
  applyImmunity,
  createHealth,
  damage,
  generateLevelPlan,
  heal,
  isGameOver,
  isImmune,
  isStarPowerActive,
} from "./upstream/logic_bundle.mjs";

export const GAME_ID = "ext_js_luna_adventures";
export const REPO_URL = "https://github.com/xnt/luna-adventures";
export const COMMIT_SHA = "b4b2ac0baea5f7cb10ca792c9530ee1135616b78";
export const LICENSE = "MIT";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const DT_MS = 1000 / TICK_RATE_HZ;

export const GRAVITY_Y = 1200;
export const FOE_EXTRA_GRAVITY_Y = 400;
export const PIT_THRESHOLD = GAME_CONFIG.groundY + GAME_CONFIG.tileSize; // 502

export const LUNA_HALF_W = 13; // 26x30 body
export const LUNA_HALF_H = 15;
export const CAT_HALF_W = 16;  // 32x32 default body
export const CAT_HALF_H = 16;
export const ROOMBA_HALF_W = 13; // 26x18 body
export const ROOMBA_HALF_H = 9;
export const ITEM_HALF_W = 12;
export const ITEM_HALF_H = 12;

// Action tokens: compact bitmask encoding
// Bit 0 (1): left, Bit 1 (2): right, Bit 2 (4): jump, Bit 3 (8): dash
export const ACTION_TOKENS = [
  "N", "L", "R", "J", "LJ", "RJ", "D", "LD", "RD", "DJ", "LDJ", "RDJ",
];

export function decodeAction(tok) {
  if (typeof tok === "object" && tok !== null) {
    return {
      left: !!tok.left,
      right: !!tok.right,
      jump: !!tok.jump,
      dash: !!tok.dash,
    };
  }
  const s = String(tok || "N");
  return {
    left: s.includes("L"),
    right: s.includes("R"),
    jump: s.includes("J"),
    dash: s.includes("D"),
  };
}

export function encodeAction({ left, right, jump, dash }) {
  let s = "";
  if (left) s += "L";
  else if (right) s += "R";
  if (dash) s += "D";
  if (jump) s += "J";
  return s || "N";
}

function makeHeadlessUi() {
  const cls = new Set();
  const classList = {
    toggle(k, force) {
      if (force === undefined) {
        if (cls.has(k)) cls.delete(k);
        else cls.add(k);
      } else if (force) cls.add(k);
      else cls.delete(k);
    },
    remove(k) {
      cls.delete(k);
    },
  };
  return {
    hpElement: { textContent: "" },
    statusElement: { textContent: "" },
    endScreen: {
      hidden: true,
      classList,
      style: { setProperty() {} },
      setAttribute() {},
    },
    endScreenKicker: { textContent: "" },
    endScreenTitle: { textContent: "" },
    endScreenMessage: { textContent: "" },
  };
}

// Build sorted static platforms matching buildLevelGeometry() in levelPlan.ts
export function buildPlatforms(plan) {
  const plats = [];
  const tile = GAME_CONFIG.tileSize;
  for (const chunk of plan.chunks) {
    for (const seg of chunk.platforms) {
      if (seg.kind === "pit") continue;
      plats.push({
        left: seg.x,
        right: seg.x + seg.width,
        top: seg.height - tile,
        bottom: seg.height,
        kind: seg.kind,
      });
    }
  }
  // Spawn platform under Luna's start position
  plats.push({
    left: 0,
    right: tile * 12,
    top: GAME_CONFIG.groundY - tile,
    bottom: GAME_CONFIG.groundY,
    kind: "ground",
  });
  plats.sort((a, b) => a.left - b.left || a.top - b.top);
  return plats;
}

const planCache = new Map();
export function getCachedPlan(seed) {
  if (!planCache.has(seed)) {
    const plan = generateLevelPlan({ seed });
    const platforms = buildPlatforms(plan);
    planCache.set(seed, { plan, platforms });
  }
  return planCache.get(seed);
}

export function createState(seed) {
  const { plan, platforms } = getCachedPlan(seed);
  const rc = new RunController({ ui: makeHeadlessUi() });
  rc.start();

  const foes = [];
  let foeId = 0;
  for (const chunk of plan.chunks) {
    for (const f of chunk.foes) {
      const isCat = f.kind === "cat";
      foes.push({
        id: foeId++,
        kind: f.kind,
        x: f.x,
        y: f.y,
        vx: isCat ? -GAME_CONFIG.catSpeed : -GAME_CONFIG.roombaSpeed,
        vy: 0,
        dir: -1,
        hw: isCat ? CAT_HALF_W : ROOMBA_HALF_W,
        hh: isCat ? CAT_HALF_H : ROOMBA_HALF_H,
        platformStartX: f.platformStartX,
        platformEndX: f.platformEndX,
        active: true,
        grounded: false,
      });
    }
  }

  const items = [];
  let itemId = 0;
  for (const chunk of plan.chunks) {
    for (const it of chunk.items) {
      items.push({
        id: itemId++,
        kind: it.kind,
        x: it.x,
        y: it.y,
        vy: 0,
        hw: ITEM_HALF_W,
        hh: ITEM_HALF_H,
        active: true,
        grounded: false,
      });
    }
  }

  // Sprite spawns at (120, groundY - 80 = 390); body center offset is (0, +1)
  const startBodyX = 120;
  const startBodyY = GAME_CONFIG.groundY - 80 + 1;

  return {
    seed,
    ownerX: plan.ownerX,
    ownerY: plan.ownerY,
    platforms,
    foes,
    items,
    totalFoes: foes.length,
    totalItems: items.length,
    luna: {
      x: startBodyX,
      y: startBodyY,
      vx: 0,
      vy: 0,
      blockedDown: false,
      wasJumpPressed: false,
    },
    tick: 0,
    nowMs: 0,
    rc,
    // Pure mirror of healthState for ultra-fast cloneState during search
    health: createHealth(),
    isEnded: false,
    hasWon: false,
    endReason: "",
    maxX: startBodyX,
    jumps: 0,
    deaths: 0,
    damageTaken: 0,
    itemsCollected: 0,
    foodCollected: 0,
    drumsticksCollected: 0,
    foesDefeated: 0,
    catsStomped: 0,
    starKills: 0,
  };
}

// Fast clone for beam/A* search (shares immutable platforms array)
export function cloneState(s) {
  return {
    seed: s.seed,
    ownerX: s.ownerX,
    ownerY: s.ownerY,
    platforms: s.platforms,
    foes: s.foes.map((f) => ({ ...f })),
    items: s.items.map((it) => ({ ...it })),
    totalFoes: s.totalFoes,
    totalItems: s.totalItems,
    luna: { ...s.luna },
    tick: s.tick,
    nowMs: s.nowMs,
    rc: null, // fast search uses mirrored health state directly
    health: { ...s.health },
    isEnded: s.isEnded,
    hasWon: s.hasWon,
    endReason: s.endReason,
    maxX: s.maxX,
    jumps: s.jumps,
    deaths: s.deaths,
    damageTaken: s.damageTaken,
    itemsCollected: s.itemsCollected,
    foodCollected: s.foodCollected,
    drumsticksCollected: s.drumsticksCollected,
    foesDefeated: s.foesDefeated,
    catsStomped: s.catsStomped,
    starKills: s.starKills,
  };
}

function resolveBodyPlatforms(body, hw, hh, prevX, prevY, platforms) {
  let blockedDown = false;
  let left = body.x - hw;
  let right = body.x + hw;
  let top = body.y - hh;
  let bottom = body.y + hh;

  const prevLeft = prevX - hw;
  const prevRight = prevX + hw;
  const prevTop = prevY - hh;
  const prevBottom = prevY + hh;

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.left > right + 4) break;
    if (p.right < left - 4) continue;

    const overlapX = right > p.left && left < p.right;
    const overlapY = bottom > p.top && top < p.bottom;
    if (!overlapX || !overlapY) continue;

    // Prioritize vertical landing when falling from above
    if (body.vy >= 0 && prevBottom <= p.top + 10) {
      body.y = p.top - hh;
      body.vy = 0;
      blockedDown = true;
      top = body.y - hh;
      bottom = body.y + hh;
    } else if (body.vy < 0 && prevTop >= p.bottom - 10) {
      body.y = p.bottom + hh;
      body.vy = 0;
      top = body.y - hh;
      bottom = body.y + hh;
    } else if (prevRight <= p.left + 8) {
      body.x = p.left - hw;
      left = body.x - hw;
      right = body.x + hw;
    } else if (prevLeft >= p.right - 8) {
      body.x = p.right + hw;
      left = body.x - hw;
      right = body.x + hw;
    }
  }
  return blockedDown;
}

export function step(s, actionTok) {
  if (s.isEnded) return s;

  const inp = decodeAction(actionTok);
  const luna = s.luna;
  const prevX = luna.x;
  const prevY = luna.y;
  const prevBottom = prevY + LUNA_HALF_H;

  // 1. Horizontal input (matches LunaScene.updateMovement)
  if (inp.left) {
    luna.vx = inp.dash ? -GAME_CONFIG.dashSpeed : -GAME_CONFIG.runSpeed;
  } else if (inp.right) {
    luna.vx = inp.dash ? GAME_CONFIG.dashSpeed : GAME_CONFIG.runSpeed;
  } else {
    luna.vx = 0;
  }

  // 2. Edge-triggered jump
  if (inp.jump && !luna.wasJumpPressed && luna.blockedDown) {
    luna.vy = -GAME_CONFIG.jumpVelocity;
    luna.blockedDown = false;
    s.jumps += 1;
  }
  luna.wasJumpPressed = inp.jump;

  // 3. Integrate Luna
  luna.vy += GRAVITY_Y * DT;
  luna.x += luna.vx * DT;
  luna.y += luna.vy * DT;

  // Clamp left world bound at 0 (not right; owner is at 15280)
  if (luna.x - LUNA_HALF_W < 0) luna.x = LUNA_HALF_W;

  // 4. Platform collision
  luna.blockedDown = resolveBodyPlatforms(luna, LUNA_HALF_W, LUNA_HALF_H, prevX, prevY, s.platforms);
  if (luna.x > s.maxX) s.maxX = luna.x;

  // 5. Update foes & items within active window (optimization that preserves determinism
  //    because foes/items far away only fall onto their own static platform and patrol).
  //    Actually updating all is super fast (<= 32 foes, <= 18 items)!
  const foeGrav = GRAVITY_Y + FOE_EXTRA_GRAVITY_Y;
  for (let i = 0; i < s.foes.length; i++) {
    const f = s.foes[i];
    if (!f.active) continue;
    const fPrevX = f.x;
    const fPrevY = f.y;
    f.vy += foeGrav * DT;
    f.x += f.vx * DT;
    f.y += f.vy * DT;
    f.grounded = resolveBodyPlatforms(f, f.hw, f.hh, fPrevX, fPrevY, s.platforms);

    const speed = f.kind === "cat" ? GAME_CONFIG.catSpeed : GAME_CONFIG.roombaSpeed;
    if (f.x <= f.platformStartX && f.dir < 0) {
      f.vx = speed;
      f.dir = 1;
    } else if (f.x >= f.platformEndX && f.dir > 0) {
      f.vx = -speed;
      f.dir = -1;
    }
    if (f.y > GAME_CONFIG.height + 100) f.active = false;
  }

  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    if (!it.active) continue;
    const iPrevX = it.x;
    const iPrevY = it.y;
    it.vy += GRAVITY_Y * DT;
    it.y += it.vy * DT;
    it.grounded = resolveBodyPlatforms(it, it.hw, it.hh, iPrevX, iPrevY, s.platforms);
  }

  // Advance clock
  s.tick += 1;
  s.nowMs = s.tick * DT_MS;

  // 6. Pit fall check (matches LunaScene.handlePitCheck)
  const lunaBottom = luna.y + LUNA_HALF_H;
  if (lunaBottom > PIT_THRESHOLD) {
    if (s.rc) {
      s.rc.onPitFall();
      s.health = { ...s.rc.getHealth() };
    } else {
      s.health = { ...s.health, hp: 0 };
    }
    s.isEnded = true;
    s.hasWon = false;
    s.deaths = 1;
    s.endReason = "pit";
    return s;
  }

  // 7. Item pickups
  const lLeft = luna.x - LUNA_HALF_W;
  const lRight = luna.x + LUNA_HALF_W;
  const lTop = luna.y - LUNA_HALF_H;
  const lBottom = luna.y + LUNA_HALF_H;

  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    if (!it.active) continue;
    if (
      lRight > it.x - it.hw &&
      lLeft < it.x + it.hw &&
      lBottom > it.y - it.hh &&
      lTop < it.y + it.hh
    ) {
      it.active = false;
      s.itemsCollected += 1;
      if (it.kind === "food") {
        s.foodCollected += 1;
        if (s.rc) {
          s.rc.onItemPickup("food", s.nowMs);
          s.health = { ...s.rc.getHealth() };
        } else {
          s.health = heal(s.health, 1);
        }
      } else {
        s.drumsticksCollected += 1;
        if (s.rc) {
          s.rc.onItemPickup("drumstick", s.nowMs);
          s.health = { ...s.rc.getHealth() };
        } else {
          s.health = applyImmunity(s.health, s.nowMs);
        }
      }
    }
  }

  // 8. Foe overlaps
  for (let i = 0; i < s.foes.length; i++) {
    const f = s.foes[i];
    if (!f.active) continue;
    if (
      lRight > f.x - f.hw &&
      lLeft < f.x + f.hw &&
      lBottom > f.y - f.hh &&
      lTop < f.y + f.hh
    ) {
      const isStomp = luna.vy > 0 && prevBottom <= f.y + 8;
      let res;
      if (s.rc) {
        res = s.rc.onFoeHit(isStomp, f.kind, s.nowMs);
        s.health = { ...s.rc.getHealth() };
      } else {
        if (isStarPowerActive(s.health, s.nowMs)) {
          res = { damaged: false, defeated: true, gameOver: false };
        } else if (isStomp && f.kind === "cat") {
          res = { damaged: false, defeated: true, gameOver: false };
        } else {
          const next = damage(s.health, 1, s.nowMs);
          if (next !== s.health) {
            s.health = next;
            res = { damaged: true, defeated: false, gameOver: isGameOver(s.health) };
          } else {
            res = { damaged: false, defeated: false, gameOver: false };
          }
        }
      }

      if (res.defeated) {
        f.active = false;
        s.foesDefeated += 1;
        if (isStomp) {
          s.catsStomped += 1;
          luna.vy = -GAME_CONFIG.jumpVelocity * 0.6;
        } else {
          s.starKills += 1;
          luna.vy = -GAME_CONFIG.jumpVelocity * 0.25;
        }
      } else if (isStomp && f.kind === "roomba") {
        luna.vy = -GAME_CONFIG.jumpVelocity * 0.3;
      }

      if (res.gameOver) {
        s.isEnded = true;
        s.hasWon = false;
        s.deaths = 1;
        s.endReason = "foe";
        return s;
      } else if (res.damaged) {
        s.damageTaken += 1;
        f.vx *= -1;
        f.dir *= -1;
      }
    }
  }

  // 9. Win check (uses sprite center x, y - 1 matching LunaScene)
  const spriteX = luna.x;
  const spriteY = luna.y - 1;
  if (s.rc) {
    const winRes = s.rc.checkWin(spriteX, spriteY, s.ownerX, s.ownerY);
    if (winRes.won) {
      s.isEnded = true;
      s.hasWon = true;
      s.endReason = "won";
    }
  } else {
    const dist = Math.hypot(spriteX - s.ownerX, spriteY - s.ownerY);
    if (dist < 50) {
      s.isEnded = true;
      s.hasWon = true;
      s.endReason = "won";
    }
  }

  return s;
}

export function getSummary(s) {
  const startX = 120;
  const endX = GAME_CONFIG.levelLength - 80;
  const progress = Math.min(1, Math.max(0, (s.maxX - startX) / (endX - startX)));
  const score =
    (s.hasWon ? 1000 : 0) +
    s.itemsCollected * 100 +
    s.drumsticksCollected * 150 +
    s.foesDefeated * 50 -
    s.damageTaken * 50 -
    s.deaths * 500;
  return {
    won: s.hasWon,
    is_ended: s.isEnded,
    end_reason: s.endReason || (s.isEnded ? "ended" : "timeout"),
    ticks: s.tick,
    seconds: Number((s.tick / TICK_RATE_HZ).toFixed(3)),
    progress: Number(progress.toFixed(6)),
    max_x: Number(s.maxX.toFixed(2)),
    final_x: Number(s.luna.x.toFixed(2)),
    final_y: Number(s.luna.y.toFixed(2)),
    hp_remaining: s.health.hp,
    deaths: s.deaths,
    damage_taken: s.damageTaken,
    jumps: s.jumps,
    items_collected: s.itemsCollected,
    food_collected: s.foodCollected,
    drumsticks_collected: s.drumsticksCollected,
    total_items: s.totalItems,
    foes_defeated: s.foesDefeated,
    cats_stomped: s.catsStomped,
    star_kills: s.starKills,
    total_foes: s.totalFoes,
    score,
  };
}

export function computeActionsSha256(actions) {
  const payload = JSON.stringify(actions);
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function computeDeterminismHash(s, actions) {
  const sum = getSummary(s);
  const actionsSha = computeActionsSha256(actions);
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed: s.seed,
    tick_rate_hz: TICK_RATE_HZ,
    summary: sum,
    actions_sha256: actionsSha,
  });
  return {
    determinism_hash: "sha256:" + crypto.createHash("sha256").update(payload).digest("hex"),
    actions_sha256: actionsSha,
  };
}

export function replayActions(seed, actions) {
  const s = createState(seed);
  for (let i = 0; i < actions.length; i++) {
    step(s, actions[i]);
    if (s.isEnded) break;
  }
  const summary = getSummary(s);
  const hashes = computeDeterminismHash(s, actions);
  return { state: s, summary, ...hashes };
}

export function verifyDoubleRun(seed, actions) {
  const r1 = replayActions(seed, actions);
  const r2 = replayActions(seed, actions);
  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.summary.ticks === r2.summary.ticks &&
    r1.summary.final_x === r2.summary.final_x &&
    r1.summary.won === r2.summary.won;
  return {
    verified: match,
    run1: r1,
    run2: r2,
  };
}
