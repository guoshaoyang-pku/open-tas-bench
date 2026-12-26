import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  BOTTOM_OFFSET,
  PLAYER_WIDTH,
  PLAYER_VELOCITY,
  BULLET_WIDTH,
  BULLET_HEIGHT,
  BULLET_SPEED,
  INVADER_WIDTH,
  INVADER_HEIGHT,
  TICK_MS,
  PLAYER_FIRE_COOLDOWN_MS,
} from './adapter.mjs';

const MAX_PLAYER_X = CANVAS_WIDTH - PLAYER_WIDTH;
const MAX_TICKS = 3600; // 120 seconds at 30 Hz

function simulateFormationPositions(invaders, velocity, velocityStep, ticksAhead) {
  let vx = velocity;
  const arr = invaders.map((a) => ({ id: a.id, x: a.x, y: a.y, w: a.w, h: a.h }));
  const maxWidth = CANVAS_WIDTH - INVADER_WIDTH;
  const states = [arr.map((a) => ({ id: a.id, x: a.x, y: a.y, w: a.w, h: a.h }))];

  for (let t = 1; t <= ticksAhead; t++) {
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].x < minX) minX = arr[i].x;
      if (arr[i].x > maxX) maxX = arr[i].x;
    }
    if (vx > 0) {
      if (maxX + vx >= 0 && maxX + vx <= maxWidth) {
        for (let i = 0; i < arr.length; i++) arr[i].x += vx;
      } else {
        vx = -(vx + velocityStep);
        for (let i = 0; i < arr.length; i++) arr[i].y += INVADER_HEIGHT;
      }
    } else {
      if (minX + vx >= 0 && minX + vx <= maxWidth) {
        for (let i = 0; i < arr.length; i++) arr[i].x += vx;
      } else {
        vx = -vx + velocityStep;
        for (let i = 0; i < arr.length; i++) arr[i].y += INVADER_HEIGHT;
      }
    }
    states.push(arr.map((a) => ({ id: a.id, x: a.x, y: a.y, w: a.w, h: a.h })));
  }
  return states;
}

/**
 * Exact reachability-based bullet danger evaluator.
 * Checks if player starting at `playerX` (after this tick's move) can escape
 * every incoming enemy bullet before its vertical overlap window [tStart, tEnd].
 */
function evaluateBulletDanger(playerX, playerY, playerW, playerH, bullets, playerDied) {
  if (playerDied) return 0;
  let penalty = 0;
  const safetyPad = 2;

  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b.pc) continue;

    // Bullet moves down by BULLET_SPEED each tick from b.y.
    // Overlaps vertically with player [playerY, playerY + playerH] when:
    //   b.y + t*v + b.h > playerY  AND  b.y + t*v < playerY + playerH
    const tStartRaw = (playerY - (b.y + b.h)) / BULLET_SPEED;
    const tEndRaw = (playerY + playerH - b.y) / BULLET_SPEED;
    if (tEndRaw < 0) continue; // Already passed below player

    const tStart = Math.max(0, Math.floor(tStartRaw));
    const tEnd = Math.ceil(tEndRaw);
    if (tStart > 35) continue;

    // Forbidden horizontal range where player AABB collides with bullet AABB
    const fMin = b.x - playerW - safetyPad;
    const fMax = b.x + b.w + safetyPad;

    if (playerX > fMin && playerX < fMax) {
      // Currently inside danger lane! How many ticks to escape left vs right?
      const distLeft = fMin >= 0 ? playerX - fMin : Infinity;
      const distRight = fMax <= MAX_PLAYER_X ? fMax - playerX : Infinity;
      const minEscapeTicks = Math.ceil(Math.min(distLeft, distRight) / PLAYER_VELOCITY);

      // Available ticks before bullet enters player vertical band (subtract 1 for safety margin)
      const ticksAvailable = Math.max(0, tStart - 1);

      if (minEscapeTicks > ticksAvailable) {
        // Guaranteed hit or razor-thin escape! Huge penalty.
        penalty += 500000 + (minEscapeTicks - ticksAvailable) * 10000;
      } else if (minEscapeTicks >= ticksAvailable - 3) {
        // Must start moving AWAY immediately!
        penalty += 20000 + (1 / (ticksAvailable - minEscapeTicks + 1)) * 5000 + Math.min(distLeft, distRight) * 150;
      } else {
        // Still have slack, gently prefer moving away from center of bullet
        penalty += 200 / (tStart + 1) + Math.min(distLeft, distRight) * 12;
      }
    }
  }
  return penalty;
}

function predictShotHit(playerX, playerY, formationStates, blocks, ignoreBlocks = false) {
  const bx = playerX + PLAYER_WIDTH / 2 - BULLET_WIDTH / 2;
  const maxFrames = formationStates.length - 1;

  for (let t = 1; t <= maxFrames; t++) {
    const by = playerY - t * BULLET_SPEED;
    if (by < -BULLET_HEIGHT) break;

    if (!ignoreBlocks) {
      for (let i = 0; i < blocks.length; i++) {
        const blk = blocks[i];
        if (bx < blk.x + blk.w && bx + BULLET_WIDTH > blk.x && by < blk.y + blk.h && by + BULLET_HEIGHT > blk.y) {
          return { type: 'block', target: blk, tickOffset: t };
        }
      }
    }

    const invs = formationStates[t];
    for (let i = 0; i < invs.length; i++) {
      const inv = invs[i];
      if (bx < inv.x + inv.w && bx + BULLET_WIDTH > inv.x && by < inv.y + inv.h && by + BULLET_HEIGHT > inv.y) {
        return { type: 'invader', target: inv, tickOffset: t };
      }
    }
  }
  return null;
}

export function createBaselineAgent() {
  let dir = 1;
  return {
    agentId: 'baseline',
    agentTier: 'baseline',
    label: 'baseline_dodge_sweep',
    maxTicks: MAX_TICKS,
    selectAction(snap) {
      const p = snap.player;
      if (!p) return '.';

      if (p.x <= 12) dir = 1;
      if (p.x >= MAX_PLAYER_X - 12) dir = -1;

      let move = dir > 0 ? 'R' : 'L';

      let nearest = null;
      let nearestDy = Infinity;
      for (const b of snap.bullets) {
        if (!b.pc) continue;
        const dy = p.y - b.y;
        if (dy >= -10 && dy < 150) {
          const overlaps = b.x < p.x + p.w + 4 && b.x + b.w > p.x - 4;
          if (overlaps && dy < nearestDy) {
            nearestDy = dy;
            nearest = b;
          }
        }
      }
      if (nearest) {
        const bCx = nearest.x + nearest.w / 2;
        const pCx = p.x + p.w / 2;
        if (bCx >= pCx) {
          move = p.x > 6 ? 'L' : 'R';
        } else {
          move = p.x < MAX_PLAYER_X - 6 ? 'R' : 'L';
        }
      }

      const fire = snap.tick % 22 < 2 ? 'F' : '';
      return (move + fire) || '.';
    },
  };
}

export function createTasSolverAgent() {
  let cooldownActive = false;
  let lastShotTimeMs = -10000;

  return {
    agentId: 'tas_solver',
    agentTier: 'tas',
    label: 'tas_intercept_clear',
    maxTicks: MAX_TICKS,
    selectAction(snap) {
      const p = snap.player;
      if (!p) return '.';

      const invs = snap.invaders;
      if (invs.length === 0) return '.';

      const timeMs = snap.timeMs;
      const elapsedSinceShot = timeMs - lastShotTimeMs;
      const needsReset = cooldownActive && elapsedSinceShot > PLAYER_FIRE_COOLDOWN_MS;
      const readyToShoot = !cooldownActive && !p.died;

      // Predict formation forward up to 78 ticks
      const formationStates = simulateFormationPositions(
        invs,
        snap.invaderVelocity,
        snap.invaderVelocityStep,
        78
      );

      // Compute formation bounds for edge-column targeting bonus
      let minInvX = Infinity;
      let maxInvX = -Infinity;
      let maxInvY = 0;
      for (const a of invs) {
        if (a.x < minInvX) minInvX = a.x;
        if (a.x > maxInvX) maxInvX = a.x;
        if (a.y > maxInvY) maxInvY = a.y;
      }

      // Find best global target X to intercept an invader (prefer lowest & edge invaders & nearby X)
      let bestGoalX = p.x;
      let bestGoalScore = -Infinity;

      for (let x = 0; x <= MAX_PLAYER_X; x += PLAYER_VELOCITY) {
        const moveTicks = Math.ceil(Math.abs(x - p.x) / PLAYER_VELOCITY);
        const danger = evaluateBulletDanger(x, p.y, p.w, p.h, snap.bullets, p.died);
        if (danger >= 500000) continue; // Never target a deadly lane

        const hit = predictShotHit(x, p.y, formationStates, snap.blocks, false);
        if (!hit) continue;

        if (hit.type === 'invader') {
          const inv = hit.target;
          const heightUrgency = (inv.y / (CANVAS_HEIGHT - BOTTOM_OFFSET)) * 420;
          // Edge-column priority: clearing the leftmost/rightmost column delays wall bounce drops!
          let edgeBonus = 0;
          if (snap.invaderVelocity > 0 && inv.x >= maxInvX - 28) edgeBonus = 60;
          if (snap.invaderVelocity < 0 && inv.x <= minInvX + 28) edgeBonus = 60;

          const distPenalty = Math.abs(x - p.x) * 1.1;
          const timePenalty = hit.tickOffset * 0.35;
          const score = 1000 + heightUrgency + edgeBonus - distPenalty - timePenalty - moveTicks * 1.2 - danger * 0.01;
          if (score > bestGoalScore) {
            bestGoalScore = score;
            bestGoalX = x;
          }
        } else if (hit.type === 'block') {
          const behind = predictShotHit(x, p.y, formationStates, snap.blocks, true);
          if (behind && behind.type === 'invader') {
            const urgency = maxInvY > 220 ? 380 : 180;
            const score = urgency + behind.target.y * 0.6 - Math.abs(x - p.x) * 1.2 - danger * 0.01;
            if (score > bestGoalScore) {
              bestGoalScore = score;
              bestGoalX = x;
            }
          }
        }
      }

      // Immediate candidates (L, ., R)
      const candidates = [
        { move: '.', x: p.x },
        { move: 'L', x: Math.max(0, p.x - PLAYER_VELOCITY) },
        { move: 'R', x: Math.min(MAX_PLAYER_X, p.x + PLAYER_VELOCITY) },
      ];

      let bestChoice = { move: '.', fire: false, score: -Infinity };

      for (const c of candidates) {
        const danger = evaluateBulletDanger(c.x, p.y, p.w, p.h, snap.bullets, p.died);
        const distToGoal = Math.abs(c.x - bestGoalX);
        const hit = predictShotHit(c.x, p.y, formationStates, snap.blocks, false);

        let moveScore = -danger - distToGoal * 2.5;
        let shouldFire = false;

        if (needsReset) {
          shouldFire = true;
          moveScore += 5;
        } else if (readyToShoot && hit && hit.type === 'invader') {
          shouldFire = true;
          moveScore += 220 + hit.target.y * 0.8;
        } else if (readyToShoot && hit && hit.type === 'block') {
          const behind = predictShotHit(c.x, p.y, formationStates, snap.blocks, true);
          if (behind && behind.type === 'invader') {
            shouldFire = true;
            moveScore += maxInvY > 220 ? 80 : 30;
          }
        }

        if (moveScore > bestChoice.score) {
          bestChoice = { move: c.move, fire: shouldFire, score: moveScore };
        }
      }

      // Sync cooldown tracking with upstream player.js fireInputHandler
      if (bestChoice.fire) {
        if (needsReset) {
          cooldownActive = false;
        } else if (readyToShoot && !p.died) {
          cooldownActive = true;
          lastShotTimeMs = timeMs + TICK_MS;
        }
      }

      if (bestChoice.move === '.' && bestChoice.fire) return 'F';
      if (bestChoice.move !== '.' && bestChoice.fire) return `${bestChoice.move}F`;
      return bestChoice.move;
    },
  };
}
