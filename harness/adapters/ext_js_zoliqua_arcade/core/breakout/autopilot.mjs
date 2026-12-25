// apps/breakout/src/logic/constants.ts
var FIELD_W = 480;
var FIELD_H = 360;
var STEP_MS = 1e3 / 120;
var MAX_SUBSTEP_PX = 2;
var MAX_FRAME_MS = 50;
var COLS = 12;
var MAX_ROWS = 9;
var BRICK_W = 38;
var BRICK_H = 14;
var BRICK_LEFT = (FIELD_W - COLS * BRICK_W) / 2;
var BRICK_TOP = 44;
var PADDLE_Y = 334;
var PADDLE_H = 10;
var PADDLE_W = 68;
var PADDLE_WIDE_W = 104;
var PADDLE_KEY_SPEED = 470;
var PADDLE_POINTER_SPEED = 2400;
var BALL_R = 4;
var BASE_SPEED = 230;
var SPEED_PER_LEVEL = 18;
var MAX_LEVEL_SPEED = 410;
var PADDLE_SPEEDUP = 1.015;
var MAX_SPEEDUP = 1.25;
var MAX_BOUNCE_ANGLE = 60 * Math.PI / 180;
var SLOW_FACTOR = 0.7;
var MAX_BALLS = 8;
var DROP_CHANCE = 0.14;
var DROP_SPEED = 95;
var DROP_W = 22;
var DROP_H = 10;
var MAX_DROPS = 3;
var WIDE_MS = 15e3;
var SLOW_MS = 12e3;
var CATCH_MS = 15e3;
var CATCH_HOLD_MS = 2500;
var POWERUP_WEIGHTS = [
  ["wide", 30],
  ["multi", 25],
  ["slow", 20],
  ["catch", 15],
  ["life", 10]
];
var MAX_LIVES = 6;
var BANNER_MS = 1600;
var ROW_POINTS = [80, 70, 60, 50, 40, 30, 20, 10, 10];
var POWERUP_POINTS = 50;
var LEVEL_CLEAR_BONUS = 500;
var levelSpeed = (level) => Math.min(MAX_LEVEL_SPEED, BASE_SPEED + (Math.max(1, level) - 1) * SPEED_PER_LEVEL);
var paddleWidth = (wideMs) => wideMs > 0 ? PADDLE_WIDE_W : PADDLE_W;

// apps/breakout/src/logic/levels.ts
var LEVELS = [
  {
    name: "Classic",
    rows: [
      "222222222222",
      "111111111111",
      "111111111111",
      "111111111111",
      "111111111111",
      "111111111111"
    ]
  },
  {
    name: "Pyramid",
    rows: [
      ".....22.....",
      "....2112....",
      "...211112...",
      "..21111112..",
      ".2111111112.",
      "211111111112"
    ]
  },
  {
    name: "Checkers",
    rows: [
      "3.3.3.3.3.3.",
      ".2.2.2.2.2.2",
      "1.1.1.1.1.1.",
      ".1.1.1.1.1.1",
      "2.2.2.2.2.2.",
      ".1.1.1.1.1.1"
    ]
  },
  {
    name: "Fortress",
    rows: [
      "#..........#",
      "#.33333333.#",
      "#.32222223.#",
      "#.32111123.#",
      "#.32111123.#",
      "#.33333333.#",
      "#..........#"
    ]
  },
  {
    name: "Invader",
    rows: [
      "..1......1..",
      "...1....1...",
      "..22222222..",
      ".22.2222.22.",
      "222222222222",
      "2.22222222.2",
      "2.2......2.2",
      "...33..33..."
    ]
  },
  {
    name: "Bulwark",
    rows: [
      "333333333333",
      "222222222222",
      "222222222222",
      "###......###",
      "111111111111",
      "111111111111",
      "1111.##.1111"
    ]
  }
];
var layoutForLevel = (level) => LEVELS[(Math.max(1, level) - 1) % LEVELS.length];
function buildBricks(layout) {
  const bricks = [];
  layout.rows.slice(0, MAX_ROWS).forEach((line, row) => {
    for (let col = 0; col < COLS; col += 1) {
      const ch = line[col] ?? ".";
      if (ch === "#") bricks.push({ col, row, hp: 1, max: 1, steel: true });
      else if (ch === "1" || ch === "2" || ch === "3") {
        const max = Number(ch);
        bricks.push({ col, row, hp: max, max, steel: false });
      }
    }
  });
  return bricks;
}
var isCleared = (bricks) => bricks.every((b) => b.steel);

// apps/breakout/src/logic/rng.ts
function nextRandom(seed) {
  const next = seed + 1831565813 >>> 0;
  let t = next;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  const value = ((t ^ t >>> 14) >>> 0) / 4294967296;
  return [value, next];
}

// apps/breakout/src/logic/game.ts
var NO_INPUT = { dir: 0, targetX: null, launch: false };
var SERVE_OFFSET = 10;
var MIN_ANGLE = 25 * Math.PI / 180;
var EPS = 0.01;
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
var brickRect = (b) => ({
  x: BRICK_LEFT + b.col * BRICK_W,
  y: BRICK_TOP + b.row * BRICK_H,
  w: BRICK_W,
  h: BRICK_H
});
var ballHits = (x, y, r) => x + BALL_R > r.x && x - BALL_R < r.x + r.w && y + BALL_R > r.y && y - BALL_R < r.y + r.h;
var NO_EFFECTS = { wideMs: 0, slowMs: 0, catchMs: 0 };
function servedBall(paddleX, level, offset = SERVE_OFFSET) {
  return {
    x: paddleX + offset,
    y: PADDLE_Y - BALL_R,
    vx: 0,
    vy: 0,
    speed: levelSpeed(level),
    stuck: true,
    caught: false,
    offset,
    heldMs: 0
  };
}
var brickPoints = (b, level) => b.steel ? 0 : (ROW_POINTS[b.row] ?? 10) * b.max * level;
function normalizeVelocity(vx, vy, speed) {
  let ang = Math.atan2(vy, vx);
  const fromHorizontal = Math.asin(Math.min(1, Math.abs(Math.sin(ang))));
  if (fromHorizontal < MIN_ANGLE) {
    const sx = Math.cos(ang) >= 0 ? 1 : -1;
    const sy = vy > 0 ? 1 : -1;
    ang = Math.atan2(sy * Math.sin(MIN_ANGLE), sx * Math.cos(MIN_ANGLE));
  }
  return [Math.cos(ang) * speed, Math.sin(ang) * speed];
}
function bounceVelocity(rel, speed) {
  const angle = clamp(rel, -1, 1) * MAX_BOUNCE_ANGLE;
  return [speed * Math.sin(angle), -speed * Math.cos(angle)];
}
function pickPowerUp(r) {
  const total = POWERUP_WEIGHTS.reduce((sum, [, w]) => sum + w, 0);
  let acc = 0;
  for (const [kind, w] of POWERUP_WEIGHTS) {
    acc += w / total;
    if (r < acc) return kind;
  }
  return POWERUP_WEIGHTS[POWERUP_WEIGHTS.length - 1][0];
}
var emit = (w, e) => w.events?.push(e);
function hitBrick(w, index) {
  const b = w.bricks[index];
  if (b.steel) {
    emit(w, "steel");
    return;
  }
  if (w.bricks === w.s.bricks) w.bricks = w.bricks.slice();
  if (b.hp > 1) {
    w.bricks[index] = { ...b, hp: b.hp - 1 };
    emit(w, "hard");
    return;
  }
  w.bricks.splice(index, 1);
  w.score += brickPoints(b, w.s.level);
  emit(w, "brick");
  const [roll, seed1] = nextRandom(w.seed);
  w.seed = seed1;
  if (roll < DROP_CHANCE && w.drops.length < MAX_DROPS) {
    const [k, seed2] = nextRandom(w.seed);
    w.seed = seed2;
    const r = brickRect(b);
    w.drops.push({ x: r.x + r.w / 2, y: r.y + r.h / 2, kind: pickPowerUp(k) });
  }
}
function findBrick(bricks, x, y) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < bricks.length; i += 1) {
    const r = brickRect(bricks[i]);
    if (!ballHits(x, y, r)) continue;
    const d = Math.abs(r.x + r.w / 2 - x) + Math.abs(r.y + r.h / 2 - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
function launchBall(b, paddleW) {
  const [vx, vy] = bounceVelocity(b.offset / (paddleW / 2), b.speed);
  return { ...b, vx, vy, stuck: false, caught: false, heldMs: 0 };
}
function moveBall(w, ball, dt, paddle) {
  let { x, y, vx, vy, speed } = ball;
  const factor = w.effects.slowMs > 0 ? SLOW_FACTOR : 1;
  const dist = speed * factor * dt;
  const n = Math.max(1, Math.ceil(dist / MAX_SUBSTEP_PX));
  const sub = dt * factor / n;
  for (let i = 0; i < n; i += 1) {
    let nx = x + vx * sub;
    if (nx - BALL_R < 0) {
      nx = BALL_R;
      vx = Math.abs(vx);
      emit(w, "wall");
    } else if (nx + BALL_R > FIELD_W) {
      nx = FIELD_W - BALL_R;
      vx = -Math.abs(vx);
      emit(w, "wall");
    }
    const bx = findBrick(w.bricks, nx, y);
    if (bx >= 0) {
      const r = brickRect(w.bricks[bx]);
      nx = vx > 0 ? r.x - BALL_R - EPS : r.x + r.w + BALL_R + EPS;
      vx = -vx;
      hitBrick(w, bx);
    }
    if (ballHits(nx, y, paddle)) {
      nx = nx < paddle.x + paddle.w / 2 ? paddle.x - BALL_R - EPS : paddle.x + paddle.w + BALL_R + EPS;
      vx = nx < paddle.x ? -Math.abs(vx) : Math.abs(vx);
    }
    x = nx;
    let ny = y + vy * sub;
    if (ny - BALL_R < 0) {
      ny = BALL_R;
      vy = Math.abs(vy);
      emit(w, "wall");
    }
    const by = findBrick(w.bricks, x, ny);
    if (by >= 0) {
      const r = brickRect(w.bricks[by]);
      ny = vy > 0 ? r.y - BALL_R - EPS : r.y + r.h + BALL_R + EPS;
      vy = -vy;
      hitBrick(w, by);
    }
    if (vy > 0 && ballHits(x, ny, paddle)) {
      if (y + BALL_R <= paddle.y + EPS) {
        const rel = (x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
        speed = Math.min(speed * PADDLE_SPEEDUP, levelSpeed(w.s.level) * MAX_SPEEDUP);
        emit(w, "paddle");
        if (w.effects.catchMs > 0) {
          const offset = clamp(x - (paddle.x + paddle.w / 2), -paddle.w / 2, paddle.w / 2);
          return { x, y: paddle.y - BALL_R, vx: 0, vy: 0, speed, stuck: true, caught: true, offset, heldMs: 0 };
        }
        [vx, vy] = bounceVelocity(rel, speed);
        ny = paddle.y - BALL_R;
      } else {
        x = x < paddle.x + paddle.w / 2 ? paddle.x - BALL_R - EPS : paddle.x + paddle.w + BALL_R + EPS;
      }
    }
    y = ny;
    if (y - BALL_R > FIELD_H) return null;
  }
  return { ...ball, x, y, vx, vy, speed };
}
function applyPowerUp(w, kind, paddleW) {
  switch (kind) {
    case "wide":
      w.effects.wideMs = WIDE_MS;
      break;
    case "slow":
      w.effects.slowMs = SLOW_MS;
      break;
    case "catch":
      w.effects.catchMs = CATCH_MS;
      break;
    case "life":
      w.lives = Math.min(MAX_LIVES, w.lives + 1);
      break;
    case "multi": {
      const free = w.balls.filter((b) => !b.stuck);
      const sources = free.length > 0 ? free : w.balls.slice(0, 1).map((b) => launchBall(b, paddleW));
      if (free.length === 0) w.balls = [...sources, ...w.balls.slice(1)];
      const extra = [];
      for (const src of sources) {
        for (const turn of [-0.45, 0.45]) {
          if (w.balls.length + extra.length >= MAX_BALLS) break;
          const c = Math.cos(turn);
          const s = Math.sin(turn);
          const [vx, vy] = normalizeVelocity(src.vx * c - src.vy * s, src.vx * s + src.vy * c, src.speed);
          extra.push({ ...src, vx, vy, stuck: false, caught: false, heldMs: 0 });
        }
      }
      w.balls = [...w.balls, ...extra];
      break;
    }
  }
}
function resetForServe(s, patch) {
  const level = patch.level ?? s.level;
  const paddleX = FIELD_W / 2;
  return {
    ...s,
    ...patch,
    paddleX,
    balls: [servedBall(paddleX, level)],
    drops: [],
    effects: { ...NO_EFFECTS }
  };
}
function step(state, dtMs, input = NO_INPUT, events) {
  if (state.status !== "running") return state;
  const ms = clamp(dtMs, 0, MAX_FRAME_MS);
  const dt = ms / 1e3;
  const w = {
    s: state,
    bricks: state.bricks,
    balls: state.balls,
    drops: state.drops.map((d) => ({ ...d })),
    effects: {
      wideMs: Math.max(0, state.effects.wideMs - ms),
      slowMs: Math.max(0, state.effects.slowMs - ms),
      catchMs: Math.max(0, state.effects.catchMs - ms)
    },
    seed: state.seed,
    score: state.score,
    lives: state.lives,
    events
  };
  let paddleW = paddleWidth(w.effects.wideMs);
  let paddleX = state.paddleX;
  if (input.targetX !== null && Number.isFinite(input.targetX)) {
    const max = PADDLE_POINTER_SPEED * dt;
    paddleX += clamp(input.targetX - paddleX, -max, max);
  } else {
    paddleX += input.dir * PADDLE_KEY_SPEED * dt;
  }
  paddleX = clamp(paddleX, paddleW / 2, FIELD_W - paddleW / 2);
  const paddle = { x: paddleX - paddleW / 2, y: PADDLE_Y, w: paddleW, h: PADDLE_H };
  const moved = [];
  let launched = false;
  for (const ball of state.balls) {
    if (ball.stuck) {
      const offset = clamp(ball.offset, -paddleW / 2, paddleW / 2);
      const heldMs = ball.caught ? ball.heldMs + ms : 0;
      let b = { ...ball, offset, heldMs, x: clamp(paddleX + offset, BALL_R, FIELD_W - BALL_R), y: PADDLE_Y - BALL_R };
      if (input.launch || ball.caught && heldMs >= CATCH_HOLD_MS) {
        b = launchBall(b, paddleW);
        launched = true;
      }
      moved.push(b);
      continue;
    }
    const next2 = moveBall(w, ball, dt, paddle);
    if (next2) moved.push(next2);
  }
  if (launched) emit(w, "launch");
  w.balls = moved;
  const kept = [];
  for (const d of w.drops) {
    d.y += DROP_SPEED * dt;
    const caught = d.x + DROP_W / 2 > paddle.x && d.x - DROP_W / 2 < paddle.x + paddle.w && d.y + DROP_H / 2 > paddle.y && d.y - DROP_H / 2 < paddle.y + paddle.h;
    if (caught) {
      applyPowerUp(w, d.kind, paddleW);
      w.score += POWERUP_POINTS * state.level;
      emit(w, "powerup");
    } else if (d.y - DROP_H / 2 <= FIELD_H) {
      kept.push(d);
    }
  }
  w.drops = kept;
  paddleW = paddleWidth(w.effects.wideMs);
  paddleX = clamp(paddleX, paddleW / 2, FIELD_W - paddleW / 2);
  let next = {
    ...state,
    bricks: w.bricks,
    balls: w.balls,
    drops: w.drops,
    effects: w.effects,
    paddleX,
    seed: w.seed,
    score: w.score,
    lives: w.lives,
    bannerMs: Math.max(0, state.bannerMs - ms)
  };
  if (isCleared(next.bricks)) {
    const level = state.level + 1;
    emit(w, "levelClear");
    return resetForServe(next, {
      level,
      score: next.score + LEVEL_CLEAR_BONUS * state.level,
      bricks: buildBricks(layoutForLevel(level)),
      banner: `Level ${level} \xB7 ${layoutForLevel(level).name}`,
      bannerMs: BANNER_MS
    });
  }
  if (next.balls.length === 0) {
    const lives = next.lives - 1;
    if (lives <= 0) {
      emit(w, "gameOver");
      return { ...next, lives: 0, status: "gameOver", drops: [], banner: "Game over", bannerMs: 0 };
    }
    emit(w, "lifeLost");
    next = resetForServe(next, { lives, banner: lives === 1 ? "Last ball!" : "Ball lost", bannerMs: BANNER_MS });
  }
  return next;
}

// apps/breakout/src/logic/autopilot.ts
var SERVE_DELAY_MS = 600;
var DEADZONE = 5;
function predictLandingX(ball) {
  if (ball.vy <= 0) return ball.x;
  const t = (PADDLE_Y - BALL_R - ball.y) / ball.vy;
  const raw = ball.x + ball.vx * Math.max(0, t);
  const span = FIELD_W - 2 * BALL_R;
  const period = 2 * span;
  let u = ((raw - BALL_R) % period + period) % period;
  if (u > span) u = period - u;
  return BALL_R + u;
}
function threat(s) {
  let best = null;
  let bestT = Infinity;
  for (const b of s.balls) {
    if (b.stuck || b.vy <= 0) continue;
    const t = (PADDLE_Y - b.y) / b.vy;
    if (t < bestT) {
      bestT = t;
      best = b;
    }
  }
  return best;
}
function aimError(s, ball) {
  const w = paddleWidth(s.effects.wideMs);
  const salt = Math.abs(Math.round(ball.vx)) * 2654435761 + s.lives * 40503 >>> 0;
  const [a, seed] = nextRandom((s.seed ^ salt) >>> 0);
  const [b] = nextRandom(seed);
  const amplitude = b < 0.1 ? w * 0.9 : w * 0.3;
  const error = (a * 2 - 1) * amplitude;
  if (Math.abs(ball.vx) < 5 && Math.abs(error) < w / 5) return error < 0 ? -w / 4 : w / 4;
  return error;
}
function autopilotInput(s) {
  const w = paddleWidth(s.effects.wideMs);
  let target = s.paddleX;
  let launch = false;
  const ball = threat(s);
  if (ball) {
    target = predictLandingX(ball) + aimError(s, ball);
  } else {
    const free = s.balls.filter((b) => !b.stuck);
    const drop = s.drops.reduce((low, d) => !low || d.y > low.y ? d : low, null);
    if (free.length === 0 && s.balls.some((b) => b.stuck)) {
      launch = s.bannerMs <= BANNER_MS - SERVE_DELAY_MS || s.balls.some((b) => b.caught);
    } else if (drop && drop.y > PADDLE_Y - 160) {
      target = drop.x;
    } else if (free.length > 0) {
      target = free.reduce((low, b) => b.y > low.y ? b : low).x;
    }
  }
  target = Math.min(FIELD_W - w / 2, Math.max(w / 2, target));
  const diff = target - s.paddleX;
  const dir = Math.abs(diff) <= DEADZONE ? 0 : diff < 0 ? -1 : 1;
  return { dir, targetX: null, launch };
}
function demoAdvance(state, ms) {
  let s = state;
  const steps = Math.max(1, Math.round(ms / STEP_MS));
  for (let i = 0; i < steps && s.status === "running"; i += 1) {
    s = step(s, STEP_MS, autopilotInput(s));
  }
  return s;
}
export {
  aimError,
  autopilotInput,
  demoAdvance,
  predictLandingX
};
