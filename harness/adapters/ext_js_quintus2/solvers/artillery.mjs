import {
  artilleryCore,
  createArtilleryGame,
  ART_RAISE,
  ART_LOWER,
  ART_FIRE,
  ARTILLERY_MAX_TICKS,
} from "../adapter.mjs";

const DT = 1 / 60;
const cfg = artilleryCore.config;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getTargets(scene) {
  return scene.findAllByType(artilleryCore.Target);
}

// Simulate projectile flight identically to upstream Projectile.onFixedUpdate
function simFlight(cannonPos, angle, power, wind, terrain) {
  let vx = Math.cos(angle) * power;
  let vy = -Math.sin(angle) * power;
  let px = cannonPos.x + Math.cos(angle) * cfg.MUZZLE_LENGTH;
  let py = cannonPos.y - Math.sin(angle) * cfg.MUZZLE_LENGTH;

  for (let frame = 1; frame <= 600; frame++) {
    vy += cfg.GRAVITY * DT;
    vx += wind * DT;
    const nx = px + vx * DT;
    const ny = py + vy * DT;
    const dx = nx - px;
    const dy = ny - py;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / cfg.SWEEP_STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = px + dx * t;
      const sy = py + dy * t;
      if (terrain.isSolid(sx, sy)) {
        return { hit: true, x: sx, y: sy, frames: frame };
      }
    }
    px = nx;
    py = ny;
    if (px < -cfg.OFFSCREEN_MARGIN || px > cfg.GAME_WIDTH + cfg.OFFSCREEN_MARGIN || py > cfg.GAME_HEIGHT + cfg.OFFSCREEN_MARGIN) {
      return { hit: false, x: px, y: py, frames: frame };
    }
  }
  return { hit: false, x: px, y: py, frames: 600 };
}

function findBestShot(cannon, targets, terrain, wind) {
  // Aim angles to test: step by exact frame increments around current angle
  const maxChargeFrames = Math.ceil((cfg.MAX_POWER - cfg.MIN_POWER) / (cfg.POWER_RATE * DT));
  let best = null;

  // Sweep target angle every 2 frames of aiming from MIN_ANGLE to MAX_ANGLE
  const angleStep = cfg.ANGLE_RATE * DT;
  const maxRaise = Math.floor((cfg.MAX_ANGLE - cannon.angle) / angleStep);
  const maxLower = Math.floor((cannon.angle - cfg.MIN_ANGLE) / angleStep);

  const candidates = [];
  for (let d = 0; d <= maxRaise; d += 2) candidates.push(d);
  for (let d = 2; d <= maxLower; d += 2) candidates.push(-d);

  // Coarse search over (deltaAimFrames, chargeFrames)
  for (const dAim of candidates) {
    const aimAngle = clamp(cannon.angle + dAim * angleStep, cfg.MIN_ANGLE, cfg.MAX_ANGLE);
    for (let cf = 2; cf <= maxChargeFrames; cf += 2) {
      // Exact Cannon charging: frame 1 sets power=MIN_POWER, frames 2..cf add POWER_RATE*DT
      const power = clamp(cfg.MIN_POWER + (cf - 1) * cfg.POWER_RATE * DT, cfg.MIN_POWER, cfg.MAX_POWER);
      const res = simFlight(cannon.position, aimAngle, power, wind, terrain);
      if (!res.hit) continue;
      // Avoid self-destruct
      if (Math.hypot(res.x - cannon.position.x, res.y - cannon.position.y) <= cfg.BLAST_RADIUS + 4) continue;

      let directHits = 0;
      let splashHits = 0;
      let minDist = Infinity;
      for (const t of targets) {
        const d = Math.hypot(res.x - t.position.x, res.y - t.position.y);
        if (d < minDist) minDist = d;
        if (d <= cfg.DIRECT_HIT_RADIUS - 0.5) directHits++;
        else if (d <= cfg.BLAST_RADIUS + cfg.TARGET_RADIUS - 1) splashHits++;
      }
      if (directHits + splashHits === 0) continue;

      const totalFrames = Math.abs(dAim) + cf + 1 + res.frames;
      const points = directHits * cfg.TARGET_POINTS * cfg.DIRECT_HIT_MULTIPLIER + splashHits * cfg.TARGET_POINTS + Math.max(0, directHits + splashHits - 1) * cfg.AMMO_BONUS;
      // Prefer highest points, then direct hits, then fewest total frames, then smallest distance
      const scoreKey = points * 1e6 + directHits * 1e5 - totalFrames * 10 - minDist;
      if (!best || scoreKey > best.scoreKey) {
        best = { scoreKey, dAim, cf, aimAngle, power, points, directHits, splashHits, minDist, totalFrames };
      }
    }
  }

  // Local 1-frame refinement around best shot
  if (best) {
    const centerAim = best.dAim;
    const centerCf = best.cf;
    for (let dAim = centerAim - 3; dAim <= centerAim + 3; dAim++) {
      if (dAim > maxRaise || dAim < -maxLower) continue;
      const aimAngle = clamp(cannon.angle + dAim * angleStep, cfg.MIN_ANGLE, cfg.MAX_ANGLE);
      for (let cf = Math.max(1, centerCf - 3); cf <= Math.min(maxChargeFrames, centerCf + 3); cf++) {
        const power = clamp(cfg.MIN_POWER + (cf - 1) * cfg.POWER_RATE * DT, cfg.MIN_POWER, cfg.MAX_POWER);
        const res = simFlight(cannon.position, aimAngle, power, wind, terrain);
        if (!res.hit) continue;
        if (Math.hypot(res.x - cannon.position.x, res.y - cannon.position.y) <= cfg.BLAST_RADIUS + 4) continue;
        let directHits = 0;
        let splashHits = 0;
        let minDist = Infinity;
        for (const t of targets) {
          const d = Math.hypot(res.x - t.position.x, res.y - t.position.y);
          if (d < minDist) minDist = d;
          if (d <= cfg.DIRECT_HIT_RADIUS - 0.5) directHits++;
          else if (d <= cfg.BLAST_RADIUS + cfg.TARGET_RADIUS - 1) splashHits++;
        }
        if (directHits + splashHits === 0) continue;
        const totalFrames = Math.abs(dAim) + cf + 1 + res.frames;
        const points = directHits * cfg.TARGET_POINTS * cfg.DIRECT_HIT_MULTIPLIER + splashHits * cfg.TARGET_POINTS + Math.max(0, directHits + splashHits - 1) * cfg.AMMO_BONUS;
        const scoreKey = points * 1e6 + directHits * 1e5 - totalFrames * 10 - minDist;
        if (scoreKey > best.scoreKey) {
          best = { scoreKey, dAim, cf, aimAngle, power, points, directHits, splashHits, minDist, totalFrames };
        }
      }
    }
  }
  return best;
}

export function solveArtilleryBaseline(seed) {
  const game = createArtilleryGame(seed);
  const actions = [];
  let queue = [];

  for (let i = 0; i < ARTILLERY_MAX_TICKS; i++) {
    if (game.currentScene instanceof artilleryCore.ResultsScene) break;
    const scene = game.currentScene;
    const cannon = scene.cannon;

    if (queue.length === 0 && cannon && cannon.canFire) {
      // Naive baseline: keep default angle, estimate charge solely from distance to nearest target (ignores wind & hills)
      const targets = getTargets(scene);
      if (targets.length > 0) {
        targets.sort((a, b) => a.position.x - b.position.x);
        const dx = targets[0].position.x - cannon.position.x;
        const roughPower = Math.sqrt(Math.max(1, dx * cfg.GRAVITY));
        const cf = clamp(Math.round((roughPower - cfg.MIN_POWER) / (cfg.POWER_RATE * DT)), 1, 120);
        for (let k = 0; k < cf; k++) queue.push(ART_FIRE);
        queue.push(0); // release to fire
      }
    }

    const mask = queue.length > 0 ? queue.shift() : 0;
    game.input.inject("aim_raise", Boolean(mask & ART_RAISE));
    game.input.inject("aim_lower", Boolean(mask & ART_LOWER));
    game.input.inject("fire", Boolean(mask & ART_FIRE));
    actions.push(mask);
    game.step();
  }
  return actions;
}

export function solveArtilleryTAS(seed) {
  const game = createArtilleryGame(seed);
  const actions = [];
  let queue = [];

  for (let i = 0; i < ARTILLERY_MAX_TICKS; i++) {
    if (game.currentScene instanceof artilleryCore.ResultsScene) break;
    const scene = game.currentScene;
    const cannon = scene.cannon;

    if (queue.length === 0 && cannon && cannon.canFire) {
      const targets = getTargets(scene);
      const best = findBestShot(cannon, targets, scene.terrain, artilleryCore.gameState.wind);
      if (best) {
        const aimMask = best.dAim > 0 ? ART_RAISE : ART_LOWER;
        for (let k = 0; k < Math.abs(best.dAim); k++) queue.push(aimMask);
        for (let k = 0; k < best.cf; k++) queue.push(ART_FIRE);
        queue.push(0); // release to fire
      }
    }

    const mask = queue.length > 0 ? queue.shift() : 0;
    game.input.inject("aim_raise", Boolean(mask & ART_RAISE));
    game.input.inject("aim_lower", Boolean(mask & ART_LOWER));
    game.input.inject("fire", Boolean(mask & ART_FIRE));
    actions.push(mask);
    game.step();
  }
  return actions;
}
