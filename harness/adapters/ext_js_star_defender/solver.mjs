import { gameConfig, encodeAction, runDemoAISystem, makeRng } from "./adapter.mjs";

export function baselineNoopPolicy() {
  return ".";
}

export function makeBaselineBuiltinAiPolicy(seed = 42) {
  // Isolate the upstream demo AI RNG from the simulation RNG so exact action replay stays deterministic.
  const aiRng = makeRng((Number(seed) ^ 0x9e3779b9) >>> 0);
  return function baselineBuiltinAiPolicy(state) {
    if (state.status !== "playing" && state.status !== "bossBattle") return ".";
    const prev = Math.random;
    Math.random = aiRng;
    try {
      return encodeAction(runDemoAISystem(state));
    } finally {
      Math.random = prev;
    }
  };
}

function clampX(x, w, gameW) {
  return Math.max(0, Math.min(gameW - w, x));
}

function collectThreats(state) {
  const threats = [];
  const p = state.player;
  const py = p.position.y;
  const ph = p.size.height;

  for (const b of state.pools.alienBullets.getActiveObjects()) {
    if (b.position.y > py + ph + 10) continue;
    threats.push({
      kind: "bullet",
      x: b.position.x,
      y: b.position.y,
      w: b.size.width,
      h: b.size.height,
      vx: b.velocity?.x || 0,
      vy: b.velocity?.y > 0.1 ? b.velocity.y : 4.2,
      weight: 1000,
      pad: 10,
    });
  }
  for (const d of state.pools.disruptorOrbs.getActiveObjects()) {
    if (d.position.y > py + ph + 15) continue;
    threats.push({
      kind: "orb",
      x: d.position.x,
      y: d.position.y,
      w: d.size.width,
      h: d.size.height,
      vx: d.velocity?.x || 0,
      vy: d.velocity?.y || 3.5,
      weight: 1200,
      pad: 14,
    });
  }
  for (const eb of state.pools.enemyBeams.getActiveObjects()) {
    threats.push({
      kind: "beam",
      x: eb.position.x,
      y: eb.position.y,
      w: eb.size.width,
      h: eb.size.height,
      vx: 0,
      vy: 0,
      weight: 1800,
      pad: 12,
    });
  }
  for (const a of state.pools.aliens.getActiveObjects()) {
    if (a.status === "alive" && a.type !== "minion") continue;
    if (a.position.y > py + ph + 20) continue;
    threats.push({
      kind: "diver",
      x: a.position.x,
      y: a.position.y,
      w: a.size.width,
      h: a.size.height,
      vx: a.velocity?.x || 0,
      vy: a.velocity?.y || 2.5,
      weight: 1100,
      pad: 14,
    });
  }
  return threats;
}

function computeFormationBounds(aliens) {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const a of aliens) {
    if (a.status !== "alive" || a.type === "minion") continue;
    if (a.position.x < minX) minX = a.position.x;
    if (a.position.x + a.size.width > maxX) maxX = a.position.x + a.size.width;
  }
  return { minX, maxX };
}

function predictAlienXWithBounce(alien, dtTicks, formationDx, gameW, minFormX, maxFormX) {
  const ax = alien.position.x + alien.size.width / 2;
  if (alien.status === "diving" || alien.type === "minion") {
    return Math.max(alien.size.width / 2, Math.min(gameW - alien.size.width / 2, ax + (alien.velocity?.x || 0) * dtTicks));
  }
  const shift = formationDx * dtTicks;
  const edgePad = 10;
  if (formationDx > 0 && maxFormX + shift > gameW - edgePad) {
    const tBounce = Math.max(0, (gameW - edgePad - maxFormX) / formationDx);
    return ax + formationDx * tBounce - formationDx * (dtTicks - tBounce);
  }
  if (formationDx < 0 && minFormX + shift < edgePad) {
    const tBounce = Math.max(0, (minFormX - edgePad) / -formationDx);
    return ax + formationDx * tBounce - formationDx * (dtTicks - tBounce);
  }
  return ax + shift;
}

function computeClaimedAlienIds(state, aliens, minFormX, maxFormX, gameW) {
  const claimed = new Set();
  const bulletSpeed = gameConfig.bullets.player.speed;
  const bulletHalfW = gameConfig.bullets.player.size.width / 2;
  const fdx = state.formation.dx;
  for (const b of state.pools.bullets.getActiveObjects()) {
    if (Math.abs(b.velocity.x) > 0.1) continue;
    const bx = b.position.x + b.size.width / 2;
    let bestAlien = null;
    let bestDt = Infinity;
    for (const a of aliens) {
      if (a.health > 1) continue;
      if (a.position.y + a.size.height > b.position.y) continue;
      const dt = (b.position.y - (a.position.y + a.size.height / 2)) / bulletSpeed;
      if (dt < 0 || dt > 60) continue;
      const ax = predictAlienXWithBounce(a, dt, fdx, gameW, minFormX, maxFormX);
      if (Math.abs(bx - ax) <= a.size.width / 2 + bulletHalfW - 1.5 && dt < bestDt) {
        bestDt = dt;
        bestAlien = a;
      }
    }
    if (bestAlien) claimed.add(bestAlien.id);
  }
  return claimed;
}

export function makeTasBeamPolicy({ tolPad = 1.0, distWeight = 1.0, diveBonus = 120, ufoPriority = 700, horizon = 42 } = {}) {
  return function tasBeamPolicy(state) {
    if (state.status !== "playing" && state.status !== "bossBattle") return ".";
    if (state.player.isEntering || state.player.isExiting) return ".";

    const gameW = gameConfig.engine.gameWidth;
    const p = state.player;
    const pw = p.size.width;
    const ph = p.size.height;
    const py = p.position.y;
    const pCenterX = p.position.x + pw / 2;
    const moveSpeed = gameConfig.player.speed;
    const bulletSpeed = gameConfig.bullets.player.speed;
    const bulletHalfW = gameConfig.bullets.player.size.width / 2;
    const fdx = state.formation.dx;
    const reversed = p.isControlsReversed;

    const aliens = state.pools.aliens.getActiveObjects();
    const { minX: minFormX, maxX: maxFormX } = computeFormationBounds(aliens);
    const claimed = computeClaimedAlienIds(state, aliens, minFormX, maxFormX, gameW);
    const ufos = state.pools.ufo.getActiveObjects().filter((u) => !u.isExploding);
    const powerUps = state.pools.powerUps.getActiveObjects();
    const threats = collectThreats(state);

    let targetX = gameW / 2;
    let bestVal = -Infinity;

    // Prioritize reachable UFO (500 pts)
    for (const u of ufos) {
      const dt = Math.max(1, (py - (u.position.y + u.size.height)) / bulletSpeed);
      const ux = u.position.x + u.size.width / 2 + u.velocity.x * dt;
      if (ux >= 20 && ux <= gameW - 20) {
        const val = ufoPriority - Math.abs(ux - pCenterX) * 0.7;
        if (val > bestVal) {
          bestVal = val;
          targetX = ux;
        }
      }
    }

    // Boss target
    if (state.boss && state.boss.defeatedPhase === "waiting") {
      targetX = state.boss.position.x + state.boss.size.width / 2;
      bestVal = Math.max(bestVal, 600);
    }

    // Unclaimed aliens with bounce-aware intercept
    for (const a of aliens) {
      if (claimed.has(a.id) && aliens.length > claimed.size) continue;
      const dt = Math.max(1, (py - (a.position.y + a.size.height / 2)) / bulletSpeed);
      const ax = predictAlienXWithBounce(a, dt, fdx, gameW, minFormX, maxFormX);
      const dist = Math.abs(ax - pCenterX);
      const lowBonus = (a.position.y / 600) * 160;
      const dBonus = a.status === "diving" ? diveBonus : 0;
      const val = dBonus + lowBonus - dist * distWeight;
      if (val > bestVal) {
        bestVal = val;
        targetX = ax;
      }
    }

    // Nearby falling power-up
    let powerUpX = null;
    for (const pu of powerUps) {
      const puX = pu.position.x + pu.size.width / 2;
      const dy = py - pu.position.y;
      if (dy >= -10 && dy <= 380 && Math.abs(puX - pCenterX) < 220) {
        powerUpX = puX;
        targetX = puX;
        break;
      }
    }

    // 3-way rolling-horizon beam evaluation
    const invinc = p.isInvincible && p.invincibilityTimer > 500;
    const dirs = [-1, 0, 1];
    let bestDir = 0;
    let bestScore = -Infinity;

    for (const d of dirs) {
      let x = p.position.x;
      let maxRisk = 0;
      let totalRisk = 0;
      for (let t = 1; t <= horizon; t++) {
        let dir = d;
        if (t > 12) {
          const cx = x + pw / 2;
          if (cx < targetX - moveSpeed) dir = 1;
          else if (cx > targetX + moveSpeed) dir = -1;
          else dir = 0;
        }
        x = clampX(x + dir * moveSpeed, pw, gameW);
        if (!invinc) {
          for (const th of threats) {
            if (th.kind === "beam") {
              if (x + pw + th.pad > th.x && x - th.pad < th.x + th.w && t <= 18) {
                const pen = th.weight * (1.2 - t / 30);
                if (pen > maxRisk) maxRisk = pen;
                totalRisk += pen * 0.5;
              }
              continue;
            }
            const tx = th.x + th.vx * t;
            const ty = th.y + th.vy * t;
            if (ty + th.h < py - 120 || ty > py + ph + 8) continue;
            const overlapX = Math.min(x + pw + th.pad, tx + th.w + th.pad) - Math.max(x - th.pad, tx - th.pad);
            const overlapY = Math.min(py + ph + 4, ty + th.h + 4) - Math.max(py - 4, ty - 4);
            if (overlapX > 0 && overlapY > 0) {
              const closeMargin =
                Math.abs(x + pw / 2 - (tx + th.w / 2)) < pw / 2 + th.w / 2 + 2 ? 2.5 : 1.0;
              const pen = th.weight * closeMargin * (1 + (horizon - t) / horizon) * (overlapX / (pw + th.w));
              if (pen > maxRisk) maxRisk = pen;
              totalRisk += pen * 0.45;
            }
          }
        }
      }
      const endCenter = x + pw / 2;
      const stepCenter = clampX(p.position.x + d * moveSpeed, pw, gameW) + pw / 2;
      const s =
        -(maxRisk * 3.0 + totalRisk) -
        Math.abs(endCenter - targetX) * 0.25 -
        Math.abs(stepCenter - targetX) * 0.22 -
        (powerUpX !== null ? Math.abs(endCenter - powerUpX) * 0.1 : 0);
      if (s > bestScore) {
        bestScore = s;
        bestDir = d;
      }
    }

    // Fire gate with bounce prediction & in-flight deduplication
    const nextFireX = clampX(p.position.x + bestDir * moveSpeed, pw, gameW) + pw / 2;
    let fire = false;
    if (state.playerShotCooldown <= 0 || p.powerUps.laserTimer > 0) {
      for (const u of ufos) {
        const dt = (py - (u.position.y + u.size.height)) / bulletSpeed;
        if (dt >= 0) {
          const ux = u.position.x + u.size.width / 2 + u.velocity.x * dt;
          if (Math.abs(nextFireX - ux) <= u.size.width / 2 + bulletHalfW) {
            fire = true;
            break;
          }
        }
      }
      if (!fire && state.boss && state.boss.defeatedPhase === "waiting") {
        const b = state.boss;
        if (Math.abs(nextFireX - (b.position.x + b.size.width / 2)) <= b.size.width / 2 + bulletHalfW) {
          fire = true;
        }
      }
      if (!fire) {
        for (const a of aliens) {
          if (claimed.has(a.id)) continue;
          const dt = Math.max(0, (py - (a.position.y + a.size.height / 2)) / bulletSpeed);
          const ax = predictAlienXWithBounce(a, dt, fdx, gameW, minFormX, maxFormX);
          if (Math.abs(nextFireX - ax) <= a.size.width / 2 + bulletHalfW - tolPad) {
            fire = true;
            break;
          }
        }
      }
    }

    const keyDir = reversed ? -bestDir : bestDir;
    if (keyDir < 0) return fire ? "LF" : "L";
    if (keyDir > 0) return fire ? "RF" : "R";
    return fire ? "F" : ".";
  };
}

export const tasBeamDodgePolicy = makeTasBeamPolicy({ tolPad: 1.0, distWeight: 1.0, diveBonus: 120, ufoPriority: 700 });
export const tasHighScorePolicy = makeTasBeamPolicy({ tolPad: 1.5, distWeight: 1.2, diveBonus: 80, ufoPriority: 900 });
