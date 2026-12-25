// Frame-level bullet-avoidance / safe-corridor + boss-tracking TAS solver
// for aaajiao/Danmaku (ext_js_danmaku). Reuses upstream sim read-only.

const DEG_TO_RAD = Math.PI / 180;
const DIAGONAL = Math.SQRT1_2;

const DEFAULT_SPEED = 3.6;
const DEFAULT_FOCUS_SPEED = 1.5;
const DEFAULT_RADIUS = 2.5;

const DIRS = [
  [0, 0, 0],
  [-1, 0, 1],
  [1, 0, 2],
  [0, -1, 4],
  [0, 1, 8],
  [-1, -1, 5],
  [1, -1, 6],
  [-1, 1, 9],
  [1, 1, 10],
];

function clampRange(value, range) {
  if (range === undefined) return value;
  if (range.max !== undefined && value > range.max) return range.max;
  if (range.min !== undefined && value < range.min) return range.min;
  return value;
}

function distToSegmentSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const nx = ax + t * dx - px;
  const ny = ay + t * dy - py;
  return nx * nx + ny * ny;
}

/**
 * Predict lethal enemy bullet shapes for ticks t = 1..horizon.
 * Applies exact MoveVector kinematics + bounce + blade/laser geometry.
 * Per-frame spatial culling keeps only bullets reachable from player by tick t.
 */
function predictBullets(run, horizon, playerX, playerY, maxSpeed, extraMargin) {
  const fw = run.field.width;
  const fh = run.field.height;
  const margin = run.field.margin;

  // Quick broad cull based on max possible bullet speed + player reach.
  const broadR = maxSpeed * horizon + 180;
  const broadSq = broadR * broadR;

  const states = [];
  for (const b of run.bullets.bullets) {
    if (b.faction !== 'enemy' || !b.alive) continue;
    if (b.laser === undefined) {
      const dx = b.x - playerX;
      const dy = b.y - playerY;
      if (dx * dx + dy * dy > broadSq) continue;
    }
    const v = b.vector;
    states.push({
      x: b.x,
      y: b.y,
      age: b.age,
      life: b.life,
      radius: b.radius,
      bounce: b.bounce,
      maxBounces: b.maxBounces,
      bounceCount: b.bounceCount,
      bladeHalf: b.bladeHalf,
      laser: b.laser,
      length: b.length,
      r: v.r,
      theta: v.theta,
      w: v.w,
      ra: v.ra,
      wa: v.wa,
      raa: v.raa,
      waa: v.waa,
      rrange: v.rrange,
      trange: v.trange,
      wrange: v.wrange,
      rarange: v.rarange,
      warange: v.warange,
      driftX: v.driftX,
      driftY: v.driftY,
      gravityX: v.gravityX,
      gravityY: v.gravityY,
    });
  }

  const frames = new Array(horizon);
  const n = states.length;
  for (let t = 0; t < horizon; t++) {
    const out = [];
    const localR = maxSpeed * (t + 1) + extraMargin;
    const localSq = localR * localR;

    for (let i = 0; i < n; i++) {
      const s = states[i];
      if (s === null) continue;

      s.theta += s.w;
      s.r += s.ra;
      s.w += s.wa;
      s.ra += s.raa;
      s.wa += s.waa;

      s.theta = clampRange(s.theta, s.trange);
      s.r = clampRange(s.r, s.rrange);
      s.w = clampRange(s.w, s.wrange);
      s.ra = clampRange(s.ra, s.rarange);
      s.wa = clampRange(s.wa, s.warange);

      s.driftX += s.gravityX;
      s.driftY += s.gravityY;

      const rad = s.theta * DEG_TO_RAD;
      const c = Math.cos(rad);
      const sn = Math.sin(rad);
      s.x += s.r * c + s.driftX;
      s.y += s.r * sn + s.driftY;
      s.age++;

      let lethal = true;
      if (s.laser !== undefined) {
        const growth = s.laser.growth ?? 0;
        if (growth !== 0) {
          let len = s.length + growth;
          const maxLen = s.laser.maxLength;
          if (maxLen !== undefined && len > maxLen) len = maxLen;
          s.length = len;
        }
        const warmup = s.laser.warmup ?? 0;
        const cooldown = s.laser.cooldown ?? 0;
        const decaying = cooldown > 0 && s.life > 0 && s.age >= s.life - cooldown;
        lethal = s.age >= warmup && !decaying;
      }

      if (s.bounce) {
        if (s.x < s.radius) {
          s.x = s.radius;
          s.theta = 180 - s.theta;
          s.driftX = -s.driftX;
          s.bounceCount++;
        } else if (s.x > fw - s.radius) {
          s.x = fw - s.radius;
          s.theta = 180 - s.theta;
          s.driftX = -s.driftX;
          s.bounceCount++;
        }
        if (s.y < s.radius) {
          s.y = s.radius;
          s.theta = 360 - s.theta;
          s.driftY = -s.driftY;
          s.bounceCount++;
        } else if (s.y > fh - s.radius) {
          s.y = fh - s.radius;
          s.theta = 360 - s.theta;
          s.driftY = -s.driftY;
          s.bounceCount++;
        }
      }

      const reach = s.laser === undefined ? margin : margin + s.length;
      if (
        (s.life > 0 && s.age >= s.life) ||
        s.x < -reach ||
        s.x > fw + reach ||
        s.y < -reach ||
        s.y > fh + reach ||
        (s.maxBounces > 0 && s.bounceCount >= s.maxBounces)
      ) {
        states[i] = null;
        continue;
      }

      if (!lethal) continue;

      if (s.laser !== undefined) {
        out.push(s.x, s.y, s.x + s.length * c, s.y + s.length * sn, s.radius);
      } else {
        const dx = s.x - playerX;
        const dy = s.y - playerY;
        const pad = s.bladeHalf + s.radius;
        if (dx * dx + dy * dy <= (localR + pad) * (localR + pad)) {
          if (s.bladeHalf > 0) {
            const bx = s.bladeHalf * c;
            const by = s.bladeHalf * sn;
            out.push(s.x - bx, s.y - by, s.x + bx, s.y + by, s.radius);
          } else {
            out.push(s.x, s.y, s.x, s.y, s.radius);
          }
        }
      }
    }
    frames[t] = out;
  }
  return frames;
}

function evalFrameSafety(px, py, playerR, pad, frame) {
  let minClearSq = Infinity;
  let pot = 0;
  const safeR = playerR + pad;
  const potR = 60;
  const potRSq = potR * potR;

  for (let i = 0; i < frame.length; i += 5) {
    const ax = frame[i];
    const ay = frame[i + 1];
    const bx = frame[i + 2];
    const by = frame[i + 3];
    const br = frame[i + 4];
    let dSq;
    if (ax === bx && ay === by) {
      const dx = px - ax;
      const dy = py - ay;
      dSq = dx * dx + dy * dy;
    } else {
      dSq = distToSegmentSq(px, py, ax, ay, bx, by);
    }
    const hitR = br + safeR;
    if (dSq <= hitR * hitR) {
      return { hit: true, minClear: Math.sqrt(dSq) - (br + playerR), pot: 1e9 };
    }
    if (dSq < minClearSq) minClearSq = dSq;
    if (dSq < potRSq) {
      pot += 1800 / (dSq + 24);
    }
  }
  const minClear = minClearSq === Infinity ? Infinity : Math.sqrt(minClearSq) - playerR;
  return { hit: false, minClear, pot };
}

function chooseTarget(run, px, py, fw, fh) {
  if (run.boss.active && run.boss.boss !== undefined) {
    return { x: run.boss.boss.x, y: run.boss.boss.y, isBoss: true };
  }
  if (run.enemies.enemies.length > 0) {
    let best = null;
    let bestScore = Infinity;
    for (const e of run.enemies.enemies) {
      if (!e.alive) continue;
      const dyPen = e.y > py ? 260 : 0;
      const s = Math.abs(e.x - px) + Math.abs(fh * 0.25 - e.y) * 0.3 + dyPen;
      if (s < bestScore) {
        bestScore = s;
        best = e;
      }
    }
    if (best !== null) return { x: best.x, y: best.y, isBoss: false };
  }
  return { x: fw * 0.5, y: fh * 0.25, isBoss: false };
}

function moveStep(x, y, dx, dy, speed, fw, fh) {
  if (dx === 0 && dy === 0) return [x, y];
  const scale = dx !== 0 && dy !== 0 ? DIAGONAL : 1;
  let nx = x + dx * speed * scale;
  let ny = y + dy * speed * scale;
  if (nx < 0) nx = 0;
  else if (nx > fw) nx = fw;
  if (ny < 0) ny = 0;
  else if (ny > fh) ny = fh;
  return [nx, ny];
}

function posGoalCost(x, y, target, fw, fh, cfg) {
  const tx = target.x;
  const preferredY = target.isBoss ? cfg.bossY : cfg.stageY;
  let wall = 0;
  const mx = cfg.wallMarginX;
  const myTop = cfg.wallMarginTop;
  const myBot = cfg.wallMarginBot;
  if (x < mx) wall += (mx - x) * (mx - x) * 0.09;
  else if (x > fw - mx) wall += (x - (fw - mx)) * (x - (fw - mx)) * 0.09;
  if (y < myTop) wall += (myTop - y) * (myTop - y) * 0.06;
  else if (y > fh - myBot) wall += (y - (fh - myBot)) * (y - (fh - myBot)) * 0.14;

  const dx = Math.abs(x - tx);
  const dy = Math.abs(y - preferredY);
  return wall + dx * cfg.alignWeightX + dy * cfg.alignWeightY;
}

/**
 * Shared-beam safe-corridor + repulsive potential field + boss-tracking TAS solver.
 */
export function createTasPolicy(userCfg = {}) {
  const cfg = {
    horizon: userCfg.horizon ?? 22,
    safetyPad: userCfg.safetyPad ?? 1.8,
    beamWidth: userCfg.beamWidth ?? 22,
    wallMarginX: userCfg.wallMarginX ?? 38,
    wallMarginTop: userCfg.wallMarginTop ?? 160,
    wallMarginBot: userCfg.wallMarginBot ?? 28,
    stageY: userCfg.stageY ?? 555,
    bossY: userCfg.bossY ?? 555,
    alignWeightX: userCfg.alignWeightX ?? 0.055,
    alignWeightY: userCfg.alignWeightY ?? 0.028,
    potWeight: userCfg.potWeight ?? 1.0,
    focusAlignX: userCfg.focusAlignX ?? 26,
    allowBomb: userCfg.allowBomb ?? false,
    bombThresholdTicks: userCfg.bombThresholdTicks ?? 2,
    extraCullMargin: userCfg.extraCullMargin ?? 62,
  };

  let lastMoveMask = 0;

  return function tasPolicy(run, tick, Button) {
    if (run.dialogue !== undefined) {
      return tick % 2 === 0 ? Button.Shot : 0;
    }

    const p = run.player;
    const fw = run.field.width;
    const fh = run.field.height;
    const speed = run.character?.player?.speed ?? DEFAULT_SPEED;
    const focusSpeed = run.character?.player?.focusSpeed ?? DEFAULT_FOCUS_SPEED;
    const playerR = p.radius ?? DEFAULT_RADIUS;

    const target = chooseTarget(run, p.x, p.y, fw, fh);
    const frames = predictBullets(run, cfg.horizon, p.x, p.y, speed, cfg.extraCullMargin);

    // 17 distinct first-tick moves (9 dirs x 2 focus speeds, minus duplicate idle).
    const candidates = [];
    for (let f = 0; f < 2; f++) {
      const slow = f === 1;
      const spd = slow ? focusSpeed : speed;
      const slowBit = slow ? Button.Slow : 0;
      for (const [dx, dy, dirMask] of DIRS) {
        if (dx === 0 && dy === 0 && slow) continue;
        const [nx, ny] = moveStep(p.x, p.y, dx, dy, spd, fw, fh);
        candidates.push({
          idx: candidates.length,
          mask: Button.Shot | dirMask | slowBit,
          dirMask,
          slow,
          x: nx,
          y: ny,
        });
      }
    }

    const pads = [cfg.safetyPad, 0.55, 0.08];
    let chosenIdx = 0;
    let bestSurvival = 0;

    for (const pad of pads) {
      // Seed shared beam with all safe tick-1 actions.
      let beam = [];
      let bestImmediateClear = -Infinity;
      let bestImmediateIdx = 0;

      for (const cand of candidates) {
        const s1 = evalFrameSafety(cand.x, cand.y, playerR, pad, frames[0]);
        if (s1.minClear > bestImmediateClear) {
          bestImmediateClear = s1.minClear;
          bestImmediateIdx = cand.idx;
        }
        if (s1.hit) continue;
        let c0 = s1.pot * cfg.potWeight + posGoalCost(cand.x, cand.y, target, fw, fh, cfg) * 0.35;
        if (cand.dirMask === (lastMoveMask & 15)) c0 -= 0.35;
        if (cand.slow && Math.abs(cand.x - target.x) <= cfg.focusAlignX && s1.minClear > 10) c0 -= 0.8;
        beam.push({
          x: cand.x,
          y: cand.y,
          cost: c0,
          minClear: s1.minClear,
          firstIdx: cand.idx,
        });
      }

      if (beam.length === 0) {
        chosenIdx = bestImmediateIdx;
        bestSurvival = 0;
        continue;
      }

      let survived = 1;
      for (let t = 1; t < cfg.horizon; t++) {
        const frame = frames[t];
        if (frame.length === 0) {
          survived = t + 1;
          continue;
        }
        const nextBeam = [];
        const discount = 1 / (1 + t * 0.14);

        for (let bi = 0; bi < beam.length; bi++) {
          const node = beam[bi];
          const stepSpd = node.minClear < 14 ? focusSpeed : speed;
          for (let di = 0; di < DIRS.length; di++) {
            const [dx, dy] = DIRS[di];
            const [nx, ny] = moveStep(node.x, node.y, dx, dy, stepSpd, fw, fh);
            const sf = evalFrameSafety(nx, ny, playerR, pad, frame);
            if (sf.hit) continue;
            const goal = posGoalCost(nx, ny, target, fw, fh, cfg);
            nextBeam.push({
              x: nx,
              y: ny,
              cost: node.cost + (sf.pot * cfg.potWeight + goal * 0.18) * discount,
              minClear: Math.min(node.minClear, sf.minClear),
              firstIdx: node.firstIdx,
            });
          }
          // When tight, also allow fast 4-cardinal escape steps.
          if (node.minClear < 14) {
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
              const [nx, ny] = moveStep(node.x, node.y, dx, dy, speed, fw, fh);
              const sf = evalFrameSafety(nx, ny, playerR, pad, frame);
              if (sf.hit) continue;
              const goal = posGoalCost(nx, ny, target, fw, fh, cfg);
              nextBeam.push({
                x: nx,
                y: ny,
                cost: node.cost + (sf.pot * cfg.potWeight + goal * 0.18) * discount,
                minClear: Math.min(node.minClear, sf.minClear),
                firstIdx: node.firstIdx,
              });
            }
          }
        }

        if (nextBeam.length === 0) break;
        nextBeam.sort((a, b) => a.cost - b.cost);

        // Keep diverse beam nodes (spatial dedup >= 4.5px), preserving distinct firstIdx too.
        const pruned = [];
        for (let ni = 0; ni < nextBeam.length && pruned.length < cfg.beamWidth; ni++) {
          const candNode = nextBeam[ni];
          let tooClose = false;
          for (let pi = 0; pi < pruned.length; pi++) {
            const dx = candNode.x - pruned[pi].x;
            const dy = candNode.y - pruned[pi].y;
            if (dx * dx + dy * dy < 20) {
              tooClose = true;
              break;
            }
          }
          if (!tooClose) pruned.push(candNode);
        }
        beam = pruned;
        survived = t + 1;
      }

      if (survived === cfg.horizon) {
        chosenIdx = beam[0].firstIdx;
        bestSurvival = survived;
        break;
      }
      if (survived > bestSurvival) {
        bestSurvival = survived;
        chosenIdx = beam[0].firstIdx;
      }
    }

    const chosen = candidates[chosenIdx] ?? candidates[0];
    let mask = chosen.mask;

    if (
      cfg.allowBomb &&
      p.invuln === 0 &&
      p.bombs > 0 &&
      !run.bombs.active &&
      bestSurvival <= cfg.bombThresholdTicks
    ) {
      mask |= Button.Bomb;
    }

    if (!chosen.slow && chosen.dirMask === 0 && Math.abs(p.x - target.x) <= cfg.focusAlignX) {
      mask |= Button.Slow;
    }

    lastMoveMask = mask;
    return mask;
  };
}
