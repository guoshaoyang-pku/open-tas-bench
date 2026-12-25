import {
  BIT_LEFT,
  BIT_RIGHT,
  BIT_UP,
  BIT_DOWN,
  BIT_SHOOT,
  BIT_SKILL,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
} from "./adapter.mjs";

const DIRS = [
  { mask: 0, mx: 0, my: 0 },
  { mask: BIT_LEFT, mx: -1, my: 0 },
  { mask: BIT_RIGHT, mx: 1, my: 0 },
  { mask: BIT_UP, mx: 0, my: -1 },
  { mask: BIT_DOWN, mx: 0, my: 1 },
  { mask: BIT_LEFT | BIT_UP, mx: -Math.SQRT1_2, my: -Math.SQRT1_2 },
  { mask: BIT_LEFT | BIT_DOWN, mx: -Math.SQRT1_2, my: Math.SQRT1_2 },
  { mask: BIT_RIGHT | BIT_UP, mx: Math.SQRT1_2, my: -Math.SQRT1_2 },
  { mask: BIT_RIGHT | BIT_DOWN, mx: Math.SQRT1_2, my: Math.SQRT1_2 },
];

const W = CANVAS_WIDTH;
const H = CANVAS_HEIGHT;

function rectDistSq(ax, ay, ahw, ahh, bx, by, bhw, bhh) {
  const dx = Math.max(0, Math.abs(ax - bx) - (ahw + bhw));
  const dy = Math.max(0, Math.abs(ay - by) - (ahh + bhh));
  return dx * dx + dy * dy;
}

function overlaps(ax, ay, ahw, ahh, bx, by, bhw, bhh) {
  return Math.abs(ax - bx) < ahw + bhw && Math.abs(ay - by) < ahh + bhh;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function chooseBaselineIdleShoot() {
  return BIT_SHOOT;
}

export function chooseBaselineSweepShoot(tick) {
  const phase = Math.floor(tick / 45) % 4;
  if (phase === 0) return BIT_LEFT | BIT_SHOOT;
  if (phase === 1) return BIT_RIGHT | BIT_SHOOT;
  if (phase === 2) return BIT_RIGHT | BIT_SHOOT;
  return BIT_LEFT | BIT_SHOOT;
}

/**
 * Rolling-horizon MPC + beam dodge + targeting solver for Sky Blaster.
 * Evaluates all 9 movement directions over a multi-step kinematic horizon
 * with a second-stage escape-branch check, strict bullet/enemy/asteroid avoidance,
 * power-up collection, and enemy alignment.
 */
export function chooseTasAction(env, cfg = {}) {
  const {
    horizon = 16,
    seg1 = 3,
    bulletPad = 7,
    homingPad = 14,
    enemyPad = 12,
    kamikazePad = 36,
    asteroidPad = 12,
    wallPad = 24,
    targetY = 585,
    alignWeight = 0.38,
    yWeight = 0.14,
    powerUpWeight = 1.6,
    useSkill = true,
    avoidTeleporter = true,
  } = cfg;

  const g = env.g;
  const p = g.player;
  const tm = g.slowMotion || 1;
  const pSpeed = p.speed;
  const phw = p.width * 0.2; // hitbox width = p.width * 0.4 => half = p.width * 0.2
  const phh = p.height * 0.2;
  const minX = p.width / 2;
  const maxX = W - p.width / 2;
  const minY = p.height / 2;
  const maxY = H - p.height / 2;
  const isVulnerable = p.invincibleTimer <= 0 && p.skillActiveTimer <= 0;

  // Snapshot active hazards/bullets/enemies once.
  const eBullets = [];
  for (let i = 0; i < g.bullets.length; i++) {
    const b = g.bullets[i];
    if (b.isPlayer) continue;
    // Skip bullets far behind/offscreen.
    if (b.y > H + 40 || b.y < -60 || b.x < -60 || b.x > W + 60) continue;
    eBullets.push({
      x: b.x,
      y: b.y,
      vx: b.vx * tm,
      vy: b.vy * tm,
      hw: b.width * 0.5,
      hh: b.height * 0.5,
      homing: !!b.homingStrength,
    });
  }

  const enemies = [];
  let targetEnemy = null;
  let bestTargetScore = -Infinity;
  for (let i = 0; i < g.enemies.length; i++) {
    const e = g.enemies[i];
    const isKam = e.type === "kamikaze";
    const isBoss = e.type === "boss";
    enemies.push({
      x: e.x,
      y: e.y,
      vx: (e.vx || 0) * tm,
      vy: (e.vy || 0) * tm,
      hw: e.width * 0.5,
      hh: e.height * 0.5,
      isKam,
      isBoss,
      hp: e.hp,
      type: e.type,
    });
    // Pick highest-value target in front of us.
    if (e.y < p.y - 20 && e.y > -20) {
      let s = 0;
      if (isBoss) s += 1000;
      if (isKam) s += 600 + e.y * 0.5;
      if (e.type === "healer" || e.type === "sniper") s += 300;
      s += e.y * 0.4 - Math.abs(e.x - p.x) * 0.5;
      if (s > bestTargetScore) {
        bestTargetScore = s;
        targetEnemy = e;
      }
    }
  }

  const asteroids = [];
  const teleporters = [];
  for (let i = 0; i < g.hazards.length; i++) {
    const h = g.hazards[i];
    if (h.type === "asteroid") {
      asteroids.push({
        x: h.x,
        y: h.y,
        vx: (h.vx || 0) * tm,
        vy: (h.vy || 0) * tm,
        hw: h.width * 0.5,
        hh: h.height * 0.5,
      });
    } else if (h.type === "teleporter" && avoidTeleporter) {
      teleporters.push({
        x: h.x,
        y: h.y,
        hw: h.width * 0.5,
        hh: h.height * 0.5,
        cooldown: h.cooldown || 0,
      });
    }
  }

  // Pick best power-up to collect when safe.
  let targetPw = null;
  let bestPwScore = -Infinity;
  for (let i = 0; i < g.powerUps.length; i++) {
    const pw = g.powerUps[i];
    if (pw.y < 140 || pw.y > H - 20) continue;
    let val = 100;
    if (pw.type === "spread" && p.powerLevel < 3) val = 450;
    else if (pw.type === "speed" && p.shootInterval > 3) val = 420;
    else if (pw.type === "shield" && !p.shieldActive) val = 380;
    else if (pw.type === "heal") val = p.hp < p.maxHp ? 520 : 280;
    else if (pw.type === "bomb") val = 320;
    else if (pw.type === "weapon") val = 80; // Keep standard/spread unless desired.
    const dist = Math.hypot(pw.x - p.x, pw.y - p.y);
    const s = val - dist * 0.9;
    if (s > bestPwScore) {
      bestPwScore = s;
      targetPw = pw;
    }
  }

  // Dynamic aim point.
  let aimX = W / 2;
  let aimY = targetY;
  if (targetEnemy) {
    aimX = clamp(targetEnemy.x, minX + 12, maxX - 12);
    if (targetEnemy.type === "boss") {
      aimY = Math.max(460, Math.min(620, targetEnemy.y + 340));
    }
  }
  if (targetPw && bestPwScore > 80) {
    // Blend towards collectible when close/valuable.
    const pwUrgency = targetPw.y > 460 ? 0.85 : 0.45;
    aimX = aimX * (1 - pwUrgency) + targetPw.x * pwUrgency;
    aimY = aimY * (1 - pwUrgency * 0.7) + clamp(targetPw.y + 8, 360, maxY - 12) * (pwUrgency * 0.7);
  }

  function evalStepSafety(x, y, t) {
    let score = 0;
    let hardHit = false;

    if (isVulnerable) {
      // Enemy bullets
      for (let i = 0; i < eBullets.length; i++) {
        const b = eBullets[i];
        const bx = b.x + b.vx * t;
        const by = b.y + b.vy * t;
        if (by > H + 20 || by < -20 || bx < -20 || bx > W + 20) continue;
        const pad = b.homing ? homingPad : bulletPad;
        const dx = Math.abs(x - bx);
        const dy = Math.abs(y - by);
        const hitW = phw + b.hw;
        const hitH = phh + b.hh;
        if (dx < hitW + (t <= 2 ? 2.5 : 1.5) && dy < hitH + (t <= 2 ? 2.5 : 1.5)) {
          hardHit = true;
          score -= 1e7 * (1 + (horizon - t) * 0.5);
          continue;
        }
        const safeW = hitW + pad;
        const safeH = hitH + pad;
        if (dx < safeW && dy < safeH) {
          const d2 = rectDistSq(x, y, phw, phh, bx, by, b.hw, b.hh);
          score -= (1800 / (d2 + 16)) * (1 + (horizon - t) * 0.08);
        }
      }

      // Enemies (including kamikaze blast zone)
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const ex = e.x + e.vx * t;
        const ey = e.y + e.vy * t;
        if (ey > H + 60 || ey < -80) continue;
        const dx = Math.abs(x - ex);
        const dy = Math.abs(y - ey);
        const hitW = phw + e.hw;
        const hitH = phh + e.hh;
        const pad = e.isKam ? kamikazePad : enemyPad;
        if (dx < hitW + 2 && dy < hitH + 2) {
          hardHit = true;
          score -= 1.2e7 * (1 + (horizon - t) * 0.5);
          continue;
        }
        if (dx < hitW + pad && dy < hitH + pad) {
          const d2 = rectDistSq(x, y, phw, phh, ex, ey, e.hw, e.hh);
          const mult = e.isKam ? 6500 : 2400;
          score -= (mult / (d2 + 25)) * (1 + (horizon - t) * 0.08);
        }
      }

      // Asteroids
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const ax = a.x + a.vx * t;
        const ay = a.y + a.vy * t;
        if (ay > H + 50 || ay < -60) continue;
        const dx = Math.abs(x - ax);
        const dy = Math.abs(y - ay);
        const hitW = phw + a.hw;
        const hitH = phh + a.hh;
        if (dx < hitW + 2 && dy < hitH + 2) {
          hardHit = true;
          score -= 1.2e7 * (1 + (horizon - t) * 0.5);
          continue;
        }
        if (dx < hitW + asteroidPad && dy < hitH + asteroidPad) {
          const d2 = rectDistSq(x, y, phw, phh, ax, ay, a.hw, a.hh);
          score -= (3500 / (d2 + 20)) * (1 + (horizon - t) * 0.08);
        }
      }
    }

    // Teleporter avoidance
    for (let i = 0; i < teleporters.length; i++) {
      const tp = teleporters[i];
      if (tp.cooldown > 0) continue;
      if (overlaps(x, y, p.width * 0.3, p.height * 0.3, tp.x, tp.y, tp.hw + 6, tp.hh + 6)) {
        score -= 400;
      }
    }

    return { score, hardHit };
  }

  function evalBranch(d1, d2) {
    let x = p.x;
    let y = p.y;
    let total = 0;
    let hitAny = false;
    for (let t = 1; t <= horizon; t++) {
      const d = t <= seg1 ? d1 : d2;
      x = clamp(x + d.mx * pSpeed, minX, maxX);
      y = clamp(y + d.my * pSpeed, minY, maxY);

      const { score: s, hardHit } = evalStepSafety(x, y, t);
      total += s;
      if (hardHit) hitAny = true;

      // Mild wall repulsion so we keep escape lanes open.
      if (x < minX + wallPad) total -= (minX + wallPad - x) * 0.4;
      if (x > maxX - wallPad) total -= (x - (maxX - wallPad)) * 0.4;
      if (y < minY + wallPad) total -= (minY + wallPad - y) * 0.5;
      if (y > maxY - wallPad * 0.6) total -= (y - (maxY - wallPad * 0.6)) * 0.4;
    }

    // Terminal alignment & objective reward.
    total -= Math.abs(x - aimX) * alignWeight * 8;
    total -= Math.abs(y - aimY) * yWeight * 8;

    // Bonus for hitting target directly on x axis.
    if (targetEnemy) {
      const exEnd = targetEnemy.x + (targetEnemy.vx || 0) * horizon * tm;
      if (Math.abs(x - exEnd) < (targetEnemy.width || 24) * 0.5) {
        total += 18;
      }
    }

    // Bonus for moving toward power-up.
    if (targetPw && bestPwScore > 80) {
      const dNow = Math.hypot(p.x - targetPw.x, p.y - targetPw.y);
      const dEnd = Math.hypot(x - targetPw.x, y - (targetPw.y + targetPw.vy * horizon));
      total += (dNow - dEnd) * powerUpWeight;
    }

    return { total, hitAny };
  }

  let bestMask = 0;
  let bestScore = -Infinity;

  for (let i = 0; i < DIRS.length; i++) {
    const d1 = DIRS[i];
    // Immediate 1-step safety check + best 2nd-segment continuation (beam over 9 dirs).
    let bestBranchScore = -Infinity;
    for (let j = 0; j < DIRS.length; j++) {
      const { total } = evalBranch(d1, DIRS[j]);
      if (total > bestBranchScore) bestBranchScore = total;
    }
    // Tiny stability bias to prevent jitter when tied.
    if (i === 0) bestBranchScore += 0.25;
    if (bestBranchScore > bestScore) {
      bestScore = bestBranchScore;
      bestMask = d1.mask;
    }
  }

  let outMask = bestMask | BIT_SHOOT;
  if (useSkill && p.skillCooldown <= 0 && g.enemies.length > 0) {
    outMask |= BIT_SKILL;
  }
  return outMask;
}
