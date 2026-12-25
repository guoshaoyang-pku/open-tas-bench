import {
  landerConfig,
  landerRules,
  glideConfig,
  glideCave,
  glideRules,
  astroConfig,
  astroRules,
} from "./dist/engine_bundle.mjs";
import {
  DT,
  createLanderEnv,
  stepLanderEnv,
  encodeLanderAction,
  LANDER_MAX_TICKS,
  createGlideEnv,
  stepGlideEnv,
  GLIDE_MAX_TICKS,
  createAstroEnv,
  stepAstroEnv,
  encodeAstroAction,
  ASTRO_MAX_TICKS,
} from "./adapter.mjs";

// =====================================================================
// LANDER SOLVERS
// =====================================================================
function simulateLanderPolicy(seed, p) {
  const env = createLanderEnv(seed);
  const actions = [];
  const padX = (env.stage.pad.x1 + env.stage.pad.x2) / 2;

  while (!env.done && env.tick < LANDER_MAX_TICKS) {
    const l = env.lander;
    const alt = landerRules.altitude(l, env.stage.ground);
    const dx = padX - l.x;

    let desiredAngle = 0;
    let thrust = false;

    if (alt > p.flareAlt) {
      // High-altitude horizontal transfer & descent control
      const targetVx = Math.max(-p.maxVx, Math.min(p.maxVx, dx * p.kx));
      const axDesired = (targetVx - l.vx) * p.kvx - env.stage.wind;
      desiredAngle = Math.max(-p.maxTilt, Math.min(p.maxTilt, Math.atan2(axDesired, Math.max(10, env.stage.gravity))));

      // Descent rate management: allow faster descent high up, brake near flareAlt
      const targetVy = alt > p.cruiseAlt ? p.vyCruise : p.vyApproach;
      const errVy = l.vy - targetVy;
      // Also brake earlier if horizontal error is still large
      const horizontalNeed = Math.abs(axDesired) > p.axThresh && alt > p.flareAlt * 1.4;
      thrust = errVy > p.vyDeadband || horizontalNeed;
      if (Math.abs(l.angle - desiredAngle) > p.burnAngleLimit && errVy < p.emergencyVy) {
        thrust = false;
      }
    } else {
      // Terminal landing flare: strictly align upright & kill vx/vy
      const targetVx = Math.max(-14, Math.min(14, dx * p.finalKx));
      const axDesired = (targetVx - l.vx) * p.finalKvx - env.stage.wind;
      desiredAngle = Math.max(-p.finalMaxTilt, Math.min(p.finalMaxTilt, Math.atan2(axDesired, Math.max(15, env.stage.gravity))));
      if (alt < p.uprightAlt) {
        desiredAngle = Math.max(-0.12, Math.min(0.12, desiredAngle));
      }
      const targetVy = alt < p.softAlt ? p.vySoft : p.vyFinal;
      thrust = l.vy > targetVy;
    }

    const angleErr = desiredAngle - l.angle;
    const turn = angleErr > p.angleDeadband ? 1 : angleErr < -p.angleDeadband ? -1 : 0;
    const code = encodeLanderAction(turn, thrust);
    actions.push(code);
    stepLanderEnv(env, code);
  }
  return { env, actions };
}

export function solveLanderBaseline(seed) {
  const { actions } = simulateLanderPolicy(seed, {
    maxVx: 24,
    kx: 0.14,
    kvx: 0.75,
    maxTilt: 0.45,
    cruiseAlt: 180,
    flareAlt: 120,
    vyCruise: 22,
    vyApproach: 18,
    vyDeadband: 0.5,
    axThresh: 14,
    burnAngleLimit: 0.55,
    emergencyVy: 34,
    finalKx: 0.1,
    finalKvx: 0.8,
    finalMaxTilt: 0.18,
    uprightAlt: 35,
    softAlt: 45,
    vySoft: 13.5,
    vyFinal: 15,
    angleDeadband: 0.04,
  });
  return actions;
}

export function solveLanderTAS(seed) {
  let best = null;
  const maxVxList = [36, 48, 60, 75];
  const kxList = [0.22, 0.34, 0.48];
  const flareAltList = [55, 75, 95, 115];
  const maxTiltList = [0.55, 0.75, 0.95];
  const vyCruiseList = [36, 48, 60, 75];
  const vySoftList = [12.5, 14.2];

  const isBetter = (a, b) => {
    if (!b) return true;
    const aLanded = a.env.outcome.kind === "landed";
    const bLanded = b.env.outcome.kind === "landed";
    if (aLanded !== bLanded) return aLanded;
    if (a.env.score !== b.env.score) return a.env.score > b.env.score;
    if (a.env.fuel !== b.env.fuel) return a.env.fuel > b.env.fuel;
    return a.env.tick < b.env.tick;
  };

  for (const maxVx of maxVxList) {
    for (const kx of kxList) {
      for (const flareAlt of flareAltList) {
        for (const maxTilt of maxTiltList) {
          for (const vyCruise of vyCruiseList) {
            for (const vySoft of vySoftList) {
              const params = {
                maxVx,
                kx,
                kvx: 1.05,
                maxTilt,
                cruiseAlt: flareAlt + 90,
                flareAlt,
                vyCruise,
                vyApproach: Math.max(26, vyCruise * 0.65),
                vyDeadband: 0.8,
                axThresh: 18,
                burnAngleLimit: 0.65,
                emergencyVy: 42,
                finalKx: 0.16,
                finalKvx: 1.15,
                finalMaxTilt: 0.19,
                uprightAlt: 24,
                softAlt: 22,
                vySoft,
                vyFinal: 28,
                angleDeadband: 0.03,
              };
              const res = simulateLanderPolicy(seed, params);
              if (isBetter(res, best)) best = { ...res, params };
            }
          }
        }
      }
    }
  }

  // Fine local refinement around best parameters
  if (best && best.env.outcome.kind === "landed") {
    const bp = best.params;
    const deltas = [
      { key: "flareAlt", vals: [-12, -6, 6, 12] },
      { key: "vyCruise", vals: [-8, -4, 4, 8, 14] },
      { key: "vyApproach", vals: [-6, -3, 3, 6] },
      { key: "softAlt", vals: [-8, -4, 4, 8] },
      { key: "vyFinal", vals: [-6, 6, 12, 18] },
      { key: "kx", vals: [-0.08, 0.08, 0.16] },
      { key: "maxTilt", vals: [-0.1, 0.1, 0.2] },
    ];
    for (let round = 0; round < 2; round++) {
      let improved = false;
      for (const d of deltas) {
        for (const dv of d.vals) {
          const cand = { ...best.params, [d.key]: best.params[d.key] + dv };
          if (cand.flareAlt < 25 || cand.softAlt < 6 || cand.vyCruise < 16 || cand.maxTilt < 0.2 || cand.maxTilt > 1.25) continue;
          const res = simulateLanderPolicy(seed, cand);
          if (isBetter(res, best)) {
            best = { ...res, params: cand };
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
  }

  return best ? best.actions : solveLanderBaseline(seed);
}

// =====================================================================
// GLIDE SOLVERS
// =====================================================================
function isGlidePointSafe(cave, x, y, scroll, margin) {
  const r = glideConfig.GLIDER_RADIUS + margin;
  if (glideRules.hitsTunnel(cave, x, y, r)) return false;
  if (glideRules.hitsAnyObstacle(cave.obstacles, x, y, r, scroll)) return false;
  return true;
}

export function solveGlideBaseline(seed) {
  const env = createGlideEnv(seed);
  const actions = [];
  while (!env.done && env.tick < GLIDE_MAX_TICKS) {
    const x = env.flight.scroll + glideConfig.PLAYER_X;
    const lookX = x + 65;
    const mid = (env.cave.ceilingAt(lookX) + env.cave.floorAt(lookX)) / 2;
    const dy = mid - env.flight.glider.y;
    const targetVy = Math.max(-280, Math.min(280, dy * 4.2));
    const thrust = env.flight.glider.vy > targetVy;
    const code = thrust ? "T" : ".";
    actions.push(code);
    stepGlideEnv(env, code);
  }
  return actions;
}

export function solveGlideTAS(seed) {
  const env = createGlideEnv(seed);
  const actions = [];
  const HORIZON = 26;
  const SUB_DT = DT;

  function rolloutScore(firstThrust, holdTicks) {
    let scroll = env.flight.scroll;
    let y = env.flight.glider.y;
    let vy = env.flight.glider.vy;
    let hovering = env.flight.hovering;
    let orbScore = 0;
    let minClear = 999;

    // Collect candidate orbs ahead
    const startX = scroll + glideConfig.PLAYER_X;
    const taken = new Set();

    for (let t = 0; t < HORIZON; t++) {
      const th = t < holdTicks ? firstThrust : false;
      // After holdTicks, apply simple survival steering toward cave path
      let useThrust = th;
      if (t >= holdTicks) {
        const px = scroll + glideConfig.PLAYER_X + 70;
        const pathY = env.cave.pathAt(px);
        useThrust = vy > Math.max(-320, Math.min(320, (pathY - y) * 5.0));
      }

      if (hovering && (useThrust || scroll > glideConfig.HOVER_DISTANCE)) hovering = false;
      scroll += glideCave.speedAtDistance(scroll) * SUB_DT;
      env.cave.extendTo(scroll + glideConfig.WIDTH + glideConfig.SEGMENT * 2);
      if (!hovering) {
        const accel = glideConfig.GRAVITY - (useThrust ? glideConfig.THRUST : 0);
        vy = Math.max(-glideConfig.MAX_VY, Math.min(glideConfig.MAX_VY, vy + accel * SUB_DT));
        y += vy * SUB_DT;
      }
      const x = scroll + glideConfig.PLAYER_X;
      if (!isGlidePointSafe(env.cave, x, y, scroll, 2.0)) {
        return -1e9 + t * 1000;
      }
      const ceil = env.cave.ceilingAt(x);
      const floor = env.cave.floorAt(x);
      const clear = Math.min(y - ceil, floor - y) - glideConfig.GLIDER_RADIUS;
      if (clear < minClear) minClear = clear;

      // Check obstacle clearance
      for (const o of env.cave.obstacles) {
        if (Math.abs(o.x - x) < o.halfW + 40) {
          if (!isGlidePointSafe(env.cave, x, y, scroll, 8)) {
            orbScore -= 120;
          }
        }
      }

      // Check orbs collected or approached
      for (const orb of env.cave.orbs) {
        if (orb.state !== "live" || taken.has(orb)) continue;
        if (orb.x > x + glideConfig.ORB_REACH + 240) break;
        const dx = orb.x - x;
        const dy = orb.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= glideConfig.ORB_REACH * glideConfig.ORB_REACH) {
          taken.add(orb);
          orbScore += 5000;
        } else if (dx > -10 && dx < 160) {
          orbScore += (160 - dx) * 0.25 - Math.abs(dy) * 0.9;
        }
      }
    }

    const endX = scroll + glideConfig.PLAYER_X;
    const pathErr = Math.abs(y - env.cave.pathAt(endX));
    return orbScore - pathErr * 1.4 + Math.min(minClear, 45) * 4.0;
  }

  function glideCaveSpeed(dist) {
    return Math.min(
      glideConfig.MAX_SPEED,
      glideConfig.START_SPEED + Math.sqrt(Math.max(0, 2 * glideConfig.ACCELERATION * dist)),
    );
  }

  // Note: use exact cave.speedAtDistance via a small inline check matching upstream
  while (!env.done && env.tick < GLIDE_MAX_TICKS) {
    const candidates = [
      { thrust: true, hold: 1 },
      { thrust: true, hold: 4 },
      { thrust: true, hold: 8 },
      { thrust: true, hold: 14 },
      { thrust: false, hold: 1 },
      { thrust: false, hold: 4 },
      { thrust: false, hold: 8 },
      { thrust: false, hold: 14 },
    ];
    let bestScore = -Infinity;
    let bestThrust = false;
    for (const c of candidates) {
      const s = rolloutScore(c.thrust, c.hold);
      if (s > bestScore) {
        bestScore = s;
        bestThrust = c.thrust;
      }
    }
    const code = bestThrust ? "T" : ".";
    actions.push(code);
    stepGlideEnv(env, code);
  }
  return actions;
}

// =====================================================================
// ASTRO SOLVERS
// =====================================================================
function wrapDelta(a, b, size) {
  let d = b - a;
  if (d > size / 2) d -= size;
  else if (d < -size / 2) d += size;
  return d;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function solveAstroBaseline(seed) {
  const env = createAstroEnv(seed);
  const actions = [];
  while (!env.done && env.tick < ASTRO_MAX_TICKS) {
    let target = null;
    let bestDist = Infinity;
    for (const r of env.rocks) {
      const dx = wrapDelta(env.ship.x, r.x, astroConfig.WIDTH);
      const dy = wrapDelta(env.ship.y, r.y, astroConfig.HEIGHT);
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        target = { dx, dy };
      }
    }
    let turn = 0;
    let fire = false;
    if (target) {
      const desired = Math.atan2(target.dy, target.dx);
      const err = normalizeAngle(desired - env.ship.angle);
      turn = err > 0.08 ? 1 : err < -0.08 ? -1 : 0;
      fire = Math.abs(err) < 0.28;
    }
    const code = encodeAstroAction(turn, false, fire);
    actions.push(code);
    stepAstroEnv(env, code);
  }
  return actions;
}

export function solveAstroTAS(seed) {
  const env = createAstroEnv(seed);
  const actions = [];

  while (!env.done && env.tick < ASTRO_MAX_TICKS) {
    const s = env.ship;
    // 1. Choose highest-priority target with exact wraparound lead-intercept
    let bestTarget = null;
    let bestPriority = Infinity;

    const consider = (tx, ty, tvx, tvy, radius, isUfo) => {
      const dx0 = wrapDelta(s.x, tx, astroConfig.WIDTH);
      const dy0 = wrapDelta(s.y, ty, astroConfig.HEIGHT);
      const dist0 = Math.hypot(dx0, dy0);
      // Iterative time-of-flight solve (accounting for ship velocity carried by bullet)
      let t = Math.min(astroConfig.BULLET_LIFE_S, dist0 / astroConfig.BULLET_SPEED);
      let aimX = dx0;
      let aimY = dy0;
      for (let it = 0; it < 3; it++) {
        aimX = dx0 + (tvx - s.vx) * t;
        aimY = dy0 + (tvy - s.vy) * t;
        const d = Math.hypot(aimX, aimY);
        t = d / astroConfig.BULLET_SPEED;
      }
      if (t > astroConfig.BULLET_LIFE_S * 0.92) return;
      const desired = Math.atan2(aimY, aimX);
      const err = Math.abs(normalizeAngle(desired - s.angle));
      // Prioritize UFO strongly (500 pts + dangerous hostile bullets), then close/dangerous rocks
      const prio = (isUfo ? -400 : 0) + dist0 + err * 120 - (isUfo ? 0 : (4 - radius / 15) * 10);
      if (prio < bestPriority) {
        bestPriority = prio;
        bestTarget = { desired, err: normalizeAngle(desired - s.angle), dist: dist0, radius, t };
      }
    };

    if (env.ufo) {
      consider(env.ufo.x, env.ufo.y, env.ufo.vx, env.ufo.vy, astroConfig.UFO_RADIUS, true);
    }
    for (const r of env.rocks) {
      consider(r.x, r.y, r.vx, r.vy, astroConfig.ROCKS[r.size].radius, false);
    }
    // Fallback if all rocks are slightly beyond bullet life
    if (!bestTarget && env.rocks.length > 0) {
      let minD = Infinity;
      for (const r of env.rocks) {
        const dx = wrapDelta(s.x, r.x, astroConfig.WIDTH);
        const dy = wrapDelta(s.y, r.y, astroConfig.HEIGHT);
        const d = Math.hypot(dx, dy);
        if (d < minD) {
          minD = d;
          const desired = Math.atan2(dy, dx);
          bestTarget = { desired, err: normalizeAngle(desired - s.angle), dist: d, radius: 12, t: 0.5 };
        }
      }
    }

    // 2. Threat evasion check: only thrust if facing away from imminent threat
    let threatX = 0;
    let threatY = 0;
    let inDanger = false;
    for (const r of env.rocks) {
      const dx = wrapDelta(s.x, r.x, astroConfig.WIDTH);
      const dy = wrapDelta(s.y, r.y, astroConfig.HEIGHT);
      const d = Math.hypot(dx, dy);
      const dangerR = astroConfig.ROCKS[r.size].radius + 78;
      if (d < dangerR) {
        inDanger = true;
        const w = (dangerR - d) / dangerR;
        threatX -= (dx / Math.max(1, d)) * w * 2;
        threatY -= (dy / Math.max(1, d)) * w * 2;
      }
    }
    for (const b of env.bullets) {
      if (!b.hostile) continue;
      const dx = wrapDelta(s.x, b.x, astroConfig.WIDTH);
      const dy = wrapDelta(s.y, b.y, astroConfig.HEIGHT);
      const d = Math.hypot(dx, dy);
      if (d < 95) {
        inDanger = true;
        threatX -= (dx / Math.max(1, d)) * 3;
        threatY -= (dy / Math.max(1, d)) * 3;
      }
    }

    let turn = 0;
    let thrust = false;
    let fire = false;

    if (inDanger && Math.hypot(threatX, threatY) > 0.2) {
      const escapeAngle = Math.atan2(threatY, threatX);
      const escapeErr = normalizeAngle(escapeAngle - s.angle);
      if (Math.abs(escapeErr) < 1.1) thrust = true;
      // Still turn to shoot if not immediately colliding
      if (bestTarget && bestTarget.dist > 55) {
        turn = bestTarget.err > 0.04 ? 1 : bestTarget.err < -0.04 ? -1 : 0;
        const aimTol = Math.max(0.035, Math.min(0.14, Math.atan2(bestTarget.radius * 0.75, Math.max(20, bestTarget.dist))));
        fire = Math.abs(bestTarget.err) <= aimTol;
      } else {
        turn = escapeErr > 0.05 ? 1 : escapeErr < -0.05 ? -1 : 0;
      }
    } else if (bestTarget) {
      turn = bestTarget.err > 0.03 ? 1 : bestTarget.err < -0.03 ? -1 : 0;
      const aimTol = Math.max(0.03, Math.min(0.13, Math.atan2(bestTarget.radius * 0.78, Math.max(20, bestTarget.dist))));
      fire = Math.abs(bestTarget.err) <= aimTol;
    }

    const code = encodeAstroAction(turn, thrust, fire);
    actions.push(code);
    stepAstroEnv(env, code);
  }
  return actions;
}
