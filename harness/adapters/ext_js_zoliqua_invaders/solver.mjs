import {
  tick,
  aliveCount,
  bombSpeed,
  decodeAction,
  encodeAction,
  builtinAutopilot,
  PLAYER_MIN_X,
  PLAYER_MAX_X,
  PLAYER_SPEED,
  PLAYER_W,
  PLAYER_Y,
  PLAYER_H,
  SHOT_SPEED,
  BUNKER_Y,
  COLS,
  ROWS,
  BOMB_W,
  BOMB_H,
  UFO_W,
  UFO_Y,
  UFO_SPEED,
  alienBox,
  bottomRowInColumn,
  formationBounds,
  marchInterval,
  bunkerPixel,
  ALIEN_POINTS,
  createRun,
  TARGET_WAVES,
  MAX_TICKS,
} from "./adapter.mjs";

const MOVE_CODES = [".", "L", "R"];

function survivesWithEscape(state, firstAction, escapeDir, horizon) {
  let s = tick(state, decodeAction(firstAction));
  if (s.phase === "dying" || s.status === "gameOver") return -1;
  const escInput = decodeAction(escapeDir);
  for (let k = 1; k < horizon; k++) {
    if (s.phase === "waveClear") return horizon;
    if (s.bombs.length === 0) return horizon;
    s = tick(s, escInput);
    if (s.phase === "dying" || s.status === "gameOver") return k;
  }
  return horizon;
}

function evaluateSafety(state, firstAction, horizon = 52) {
  if (state.bombs.length === 0) {
    const s = tick(state, decodeAction(firstAction));
    const ok = s.phase !== "dying" && s.status !== "gameOver";
    return { safe: ok, bestHorizon: ok ? horizon : 0, minDistBomb: 999 };
  }
  let best = -1;
  for (const esc of [".", "L", "R"]) {
    const h = survivesWithEscape(state, firstAction, esc, horizon);
    if (h > best) best = h;
    if (best >= horizon) break;
  }
  if (best < horizon) {
    const s1 = tick(state, decodeAction(firstAction));
    if (s1.phase !== "dying" && s1.status !== "gameOver") {
      for (const dir1 of ["L", "R", "."]) {
        let cur = s1;
        let dead = false;
        const step1 = Math.min(12, Math.floor(horizon / 3));
        for (let k = 1; k < step1; k++) {
          cur = tick(cur, decodeAction(dir1));
          if (cur.phase === "dying" || cur.status === "gameOver") {
            dead = true;
            if (k > best) best = k;
            break;
          }
        }
        if (dead) continue;
        for (const dir2 of ["L", "R", "."]) {
          let cur2 = cur;
          let k2 = step1;
          for (; k2 < horizon; k2++) {
            if (cur2.bombs.length === 0 || cur2.phase === "waveClear") {
              k2 = horizon;
              break;
            }
            cur2 = tick(cur2, decodeAction(dir2));
            if (cur2.phase === "dying" || cur2.status === "gameOver") break;
          }
          if (k2 > best) best = k2;
          if (best >= horizon) break;
        }
        if (best >= horizon) break;
      }
    }
  }
  const sNext = tick(state, decodeAction(firstAction));
  let minDist = 999;
  const cx = sNext.playerX + PLAYER_W / 2;
  for (const b of sNext.bombs) {
    if (b.y > PLAYER_Y + PLAYER_H) continue;
    const dx = Math.abs(b.x + BOMB_W / 2 - cx);
    const dy = Math.max(0, PLAYER_Y - (b.y + BOMB_H));
    const d = dx * 2.2 + dy * 0.4;
    if (d < minDist) minDist = d;
  }
  return { safe: best >= horizon, bestHorizon: best, minDistBomb: minDist };
}

function simulateShotNow(state, moveCode) {
  if (state.shot || state.shotCooldown > 0 || state.phase !== "play") {
    return { hit: "none", ticks: 999, scoreGain: 0, dangerousBomb: false };
  }
  const fireCode = moveCode === "." ? "F" : moveCode + "F";
  const prevScore = state.score;
  const prevBombs = state.bombs.length;
  const shotX = Math.floor(state.playerX) + Math.floor(PLAYER_W / 2);
  let s = tick(state, decodeAction(fireCode));
  if (s.phase === "dying") {
    return { hit: "none", ticks: 0, scoreGain: 0, dangerousBomb: false };
  }
  if (!s.shot) {
    if (s.score > prevScore) return { hit: "alien", ticks: 1, scoreGain: s.score - prevScore, dangerousBomb: false };
    if (s.bombs.length < prevBombs) return { hit: "bomb", ticks: 1, scoreGain: 0, dangerousBomb: true };
    return { hit: "bunker", ticks: 1, scoreGain: 0, dangerousBomb: false };
  }
  for (let k = 2; k <= 58; k++) {
    const beforeBombs = s.bombs;
    const beforeScore = s.score;
    const beforeAlive = aliveCount(s.alive);
    const beforeUfo = s.ufo !== null;
    s = tick(s, decodeAction("."));
    if (s.phase === "waveClear") {
      return { hit: "alien", ticks: k, scoreGain: s.score - beforeScore, dangerousBomb: false };
    }
    if (!s.shot) {
      if (aliveCount(s.alive) < beforeAlive) {
        return { hit: "alien", ticks: k, scoreGain: s.score - beforeScore, dangerousBomb: false };
      }
      if (beforeUfo && !s.ufo && s.score > beforeScore) {
        return { hit: "ufo", ticks: k, scoreGain: s.score - beforeScore, dangerousBomb: false };
      }
      if (s.bombs.length < beforeBombs.length) {
        const dangerous = beforeBombs.some((b) => Math.abs(b.x + BOMB_W / 2 - shotX) <= 10 && b.y > PLAYER_Y - 90);
        return { hit: "bomb", ticks: k, scoreGain: 0, dangerousBomb: dangerous };
      }
      const hitTop = s.effects.some((e) => e.kind === "shot" && e.ttl >= 15);
      return { hit: hitTop ? "top" : "bunker", ticks: k, scoreGain: 0, dangerousBomb: false };
    }
  }
  return { hit: "none", ticks: 999, scoreGain: 0, dangerousBomb: false };
}

function bunkerClearAtX(state, shotX, alienY) {
  for (let y = BUNKER_Y + 15; y >= Math.max(BUNKER_Y, alienY); y--) {
    if (bunkerPixel(state.bunkers, shotX, y)) return false;
  }
  return true;
}

function chooseBestTargetX(state) {
  const px = state.playerX;
  const cx = Math.floor(px) + Math.floor(PLAYER_W / 2);
  const alive = aliveCount(state.alive);
  const bounds = formationBounds(state.alive, state.fx, state.fy);
  const interval = marchInterval(Math.max(1, alive), state.wave);

  let bestX = px;
  let bestScore = -1e9;

  if (state.ufo) {
    const travelFlight = (PLAYER_Y - UFO_Y) / SHOT_SPEED;
    const uxCenter = state.ufo.x + UFO_W / 2 + state.ufo.dir * UFO_SPEED * travelFlight;
    const uShotX = Math.round(uxCenter);
    const uPlayerX = Math.min(PLAYER_MAX_X, Math.max(PLAYER_MIN_X, uShotX - Math.floor(PLAYER_W / 2)));
    const moveTicks = Math.abs(uPlayerX - px) / PLAYER_SPEED;
    if (moveTicks < 36 && bunkerClearAtX(state, uShotX, UFO_Y)) {
      const score = 260 - moveTicks * 2.2;
      if (score > bestScore) {
        bestScore = score;
        bestX = uPlayerX;
      }
    }
  }

  const freezeTicks = state.effects.reduce((m, e) => (e.kind === "alien" ? Math.max(m, e.ttl) : m), 0);
  for (let col = 0; col < COLS; col++) {
    const row = bottomRowInColumn(state.alive, col);
    if (row < 0) continue;
    const b = alienBox(row * COLS + col, state.fx, state.fy, state.frame);
    const flightTicks = (PLAYER_Y - (b.y + 4)) / SHOT_SPEED;

    const roughMove = Math.abs(b.x + b.mask.w / 2 - cx) / PLAYER_SPEED;
    const effectiveMarchTicks = Math.max(0, roughMove + flightTicks - freezeTicks);
    const marchSteps = Math.floor((effectiveMarchTicks + Math.max(0, interval - state.marchTimer)) / interval);
    const predictedShift = state.dir * 2 * marchSteps;

    const isEdgeCol = bounds && (b.x <= bounds.minX + 2 || b.x + b.mask.w >= bounds.maxX - 2);
    const heightUrgency = Math.max(0, (b.y - 100) * 1.4);
    const edgeBonus = isEdgeCol ? 18 : 0;
    const valueBonus = ALIEN_POINTS[b.kind] * 0.15;

    for (let dxOff = 0; dxOff <= b.mask.w - 1; dxOff += 2) {
      const targetShotX = Math.floor(b.x + dxOff + predictedShift);
      const targetPX = Math.min(PLAYER_MAX_X, Math.max(PLAYER_MIN_X, targetShotX - Math.floor(PLAYER_W / 2)));
      const moveTicks = Math.abs(targetPX - px) / PLAYER_SPEED;
      const clear = bunkerClearAtX(state, targetShotX, b.y);
      if (!clear && alive > 6) continue;

      const totalTime = moveTicks + flightTicks;
      let bombPenalty = 0;
      const bSpeed = bombSpeed(state);
      for (const bomb of state.bombs) {
        const dy = PLAYER_Y - (bomb.y + BOMB_H);
        if (dy < -4) continue;
        const arrival = dy / bSpeed;
        const distAfter = Math.abs(bomb.x + BOMB_W / 2 - (targetPX + PLAYER_W / 2));
        if (Math.abs(arrival - moveTicks) < 28 && distAfter < 11) {
          bombPenalty += 45 - distAfter * 2;
        }
      }

      const bunkerPenalty = clear ? 0 : 95;
      const sc = 120 - totalTime * 1.8 + heightUrgency + edgeBonus + valueBonus - bombPenalty - bunkerPenalty;
      if (sc > bestScore) {
        bestScore = sc;
        bestX = targetPX;
      }
    }
  }

  return bestX;
}

export function chooseTasAction(state) {
  if (state.status !== "running" || state.phase === "dying") return ".";
  if (state.phase === "waveClear") {
    const pref = 64;
    if (state.playerX < pref - 1) return "R";
    if (state.playerX > pref + 1) return "L";
    return ".";
  }

  const canFire = !state.shot && state.shotCooldown === 0;
  const targetX = chooseBestTargetX(state);
  const desiredMove =
    targetX > state.playerX + PLAYER_SPEED * 0.45
      ? "R"
      : targetX < state.playerX - PLAYER_SPEED * 0.45
      ? "L"
      : ".";

  const candidates = [];
  for (const move of MOVE_CODES) {
    const fireOptions = canFire ? [false, true] : [false];
    for (const fire of fireOptions) {
      const code = fire ? (move === "." ? "F" : move + "F") : move;
      const safety = evaluateSafety(state, code, 52);
      const shotInfo = fire ? simulateShotNow(state, move) : null;
      candidates.push({ code, move, fire, safety, shotInfo });
    }
  }

  const safeCands = candidates.filter((c) => c.safety.safe);
  const pool = safeCands.length > 0 ? safeCands : candidates;

  let best = pool[0];
  let bestVal = -1e12;
  for (const c of pool) {
    let val = 0;
    if (safeCands.length === 0) {
      val += c.safety.bestHorizon * 10000 + c.safety.minDistBomb * 10;
    }

    const nextX =
      c.move === "L"
        ? Math.max(PLAYER_MIN_X, state.playerX - PLAYER_SPEED)
        : c.move === "R"
        ? Math.min(PLAYER_MAX_X, state.playerX + PLAYER_SPEED)
        : state.playerX;
    const distBefore = Math.abs(state.playerX - targetX);
    const distAfter = Math.abs(nextX - targetX);
    val += (distBefore - distAfter) * 14;
    if (c.move === desiredMove) val += 4;

    const edgeRoom = Math.min(nextX - PLAYER_MIN_X, PLAYER_MAX_X - nextX);
    val += Math.min(10, edgeRoom) * 0.25;
    val += Math.min(40, c.safety.minDistBomb) * 0.2;

    if (c.fire && c.shotInfo) {
      const si = c.shotInfo;
      if (si.hit === "ufo") {
        val += 300 - si.ticks * 1.5;
      } else if (si.hit === "alien") {
        val += 180 - si.ticks * 1.6 + si.scoreGain * 0.25;
      } else if (si.hit === "bomb" && si.dangerousBomb) {
        val += 140 - si.ticks * 1.0;
      } else if (si.hit === "bomb") {
        val += 12;
      } else if (si.hit === "bunker") {
        const alive = aliveCount(state.alive);
        val += alive <= 5 ? -5 : -65;
      } else if (si.hit === "top") {
        val -= 55;
      }
    }

    if (val > bestVal) {
      bestVal = val;
      best = c;
    }
  }

  return best.code;
}

export function solveAgent(agentId, seed, targetWaves = TARGET_WAVES, maxTicks = MAX_TICKS) {
  let s = createRun(seed);
  const actions = [];
  const t0 = performance.now();

  for (let i = 0; i < maxTicks; i++) {
    if (s.status !== "running") break;
    if (s.phase === "waveClear" && s.wave >= targetWaves) break;

    let code = ".";
    if (agentId === "baseline_noop") {
      code = ".";
    } else if (agentId === "builtin_autopilot") {
      code = encodeAction(builtinAutopilot(s));
    } else if (agentId === "tas_zero_death_fast") {
      code = chooseTasAction(s);
    } else {
      throw new Error(`Unknown agentId: ${agentId}`);
    }

    actions.push(code);
    s = tick(s, decodeAction(code));
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  return { actions, elapsedSec };
}
