#!/usr/bin/env node
/**
 * Headless deterministic Node.js VM adapter for dmcinnes/HTML5-Asteroids.
 * Drives unmodified upstream vector_battle_regular.typeface.js + game.js
 * (pinned SHA 930301cbda83ed3b120f64b801d937d077ee2da0) with:
 *   - minimal jQuery/DOM/Canvas/Audio stubs
 *   - $.browser.mozilla = true so upstream uses its real pointInPolygon collision math
 *   - virtual 60 Hz Date.now() clock & captured requestAnimationFrame loop
 *   - seeded Math.random() (mulberry32)
 *   - input-trace replay double-run SHA-256 verification
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

const UPSTREAM_DIR = process.env.ASTEROIDS_UPSTREAM_DIR || '/tmp/open-tas-ext-batch3/HTML5-Asteroids';
const PINNED_SHA = '930301cbda83ed3b120f64b801d937d077ee2da0';
const GAME_ID = 'ext_asteroids';
const LEVEL_ID = 'classic-780x540';
const CANVAS_WIDTH = 780;
const CANVAS_HEIGHT = 540;
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const DEFAULT_SEED = 42;
const DEFAULT_MAX_TICKS = 3600; // 60 seconds at 60 Hz

function verifyUpstreamSha(dir) {
  const gamePath = path.join(dir, 'game.js');
  const fontPath = path.join(dir, 'vector_battle_regular.typeface.js');
  if (!fs.existsSync(gamePath)) {
    throw new Error(`Missing upstream game.js at ${gamePath}`);
  }
  if (!fs.existsSync(fontPath)) {
    throw new Error(`Missing upstream vector_battle_regular.typeface.js at ${fontPath}`);
  }
  const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (sha !== PINNED_SHA) {
    throw new Error(`Upstream SHA mismatch: expected ${PINNED_SHA}, got ${sha}`);
  }
  return { gamePath, fontPath, sha };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isPlainObject(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) return false;
  const proto = Object.getPrototypeOf(obj);
  return proto === Object.prototype || proto === null;
}

function jqueryExtend(...args) {
  let deep = false;
  let i = 0;
  if (typeof args[0] === 'boolean') {
    deep = args[0];
    i = 1;
  }
  let target = args[i] || {};
  i += 1;
  if (typeof target !== 'object' && typeof target !== 'function') {
    target = {};
  }
  for (; i < args.length; i++) {
    const src = args[i];
    if (src == null) continue;
    for (const key in src) {
      const copy = src[key];
      if (target === copy) continue;
      if (deep && copy && (isPlainObject(copy) || Array.isArray(copy))) {
        const current = target[key];
        const clone = Array.isArray(copy)
          ? (Array.isArray(current) ? current : [])
          : (isPlainObject(current) ? current : {});
        target[key] = jqueryExtend(true, clone, copy);
      } else if (copy !== undefined) {
        target[key] = copy;
      }
    }
  }
  return target;
}

function makeCanvasContext2D() {
  const noop = () => {};
  return {
    lineWidth: 1,
    strokeStyle: '#000000',
    fillStyle: '#000000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    clearRect: noop,
    strokeRect: noop,
    fillRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    stroke: noop,
    fill: noop,
    isPointInPath: () => false,
  };
}

function encodeAction(keys) {
  const active = [];
  if (keys.left) active.push('left');
  if (keys.right) active.push('right');
  if (keys.up) active.push('up');
  if (keys.space) active.push('space');
  return active.length > 0 ? active.join('+') : 'none';
}

function decodeAction(str) {
  const keys = { left: false, right: false, up: false, space: false };
  if (!str || str === 'none') return keys;
  for (const part of str.split('+')) {
    if (part in keys) keys[part] = true;
  }
  return keys;
}

function wrapDelta(a, b, size) {
  let d = b - a;
  if (d > size / 2) d -= size;
  if (d < -size / 2) d += size;
  return d;
}

function normAngleDeg(deg) {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

function createHeadlessHarness(fontCode, gameCode, seed) {
  let virtualNow = 1000000;
  let rafCallback = null;
  const readyCallbacks = [];
  const keydownHandlers = [];
  const keyupHandlers = [];
  const ctx2d = makeCanvasContext2D();
  const canvasEl = {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    getContext: (type) => (type === '2d' ? ctx2d : null),
  };

  const seededRandom = mulberry32(seed);
  const patchedMath = Object.create(Math);
  patchedMath.random = seededRandom;

  const patchedDate = function Date(...args) {
    if (args.length === 0) return new globalThis.Date(virtualNow);
    return new globalThis.Date(...args);
  };
  patchedDate.now = () => virtualNow;
  patchedDate.parse = globalThis.Date.parse;
  patchedDate.UTC = globalThis.Date.UTC;
  patchedDate.prototype = globalThis.Date.prototype;

  class AudioStub {
    constructor(src) {
      this.src = src;
      this.muted = true;
      this.duration = 1;
      this.currentTime = 0;
    }
    play() {}
    load() {}
  }

  function makeJQuery(arg) {
    if (typeof arg === 'function') {
      readyCallbacks.push(arg);
      return;
    }
    if (arg === '#canvas') {
      const arr = [canvasEl];
      arr.width = () => CANVAS_WIDTH;
      arr.height = () => CANVAS_HEIGHT;
      return arr;
    }
    if (arg === sandbox || arg === sandbox.window || (arg && arg.window === arg)) {
      const wrapper = {
        keydown(fn) {
          keydownHandlers.push(fn);
          return wrapper;
        },
        keyup(fn) {
          keyupHandlers.push(fn);
          return wrapper;
        },
      };
      return wrapper;
    }
    return { width: () => 0, height: () => 0 };
  }
  makeJQuery.isFunction = (v) => typeof v === 'function';
  makeJQuery.extend = jqueryExtend;
  makeJQuery.browser = { mozilla: true };

  const sandbox = {
    ipad: false,
    gameStart: false,
    requestAnimationFrame(cb) {
      rafCallback = cb;
      return 1;
    },
    setTimeout(cb) {
      rafCallback = cb;
      return 1;
    },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    document: { getElementById: (id) => (id === 'canvas' ? canvasEl : null) },
    navigator: { userAgent: 'Mozilla/5.0 headless-node' },
    $: makeJQuery,
    jQuery: makeJQuery,
    Audio: AudioStub,
    Math: patchedMath,
    Date: patchedDate,
    console,
  };
  const windowObj = sandbox;
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  vm.runInContext(fontCode, context, { filename: 'vector_battle_regular.typeface.js' });
  vm.runInContext(gameCode, context, { filename: 'game.js' });

  for (const fn of readyCallbacks) {
    fn();
  }

  function applyKeys(keys) {
    const ks = sandbox.KEY_STATUS;
    ks.left = Boolean(keys.left);
    ks.right = Boolean(keys.right);
    ks.up = Boolean(keys.up);
    ks.space = Boolean(keys.space);
    ks.keyDown = ks.left || ks.right || ks.up || ks.space;
  }

  function stepFrame(keys) {
    if (typeof rafCallback !== 'function') {
      throw new Error('No requestAnimationFrame callback queued');
    }
    applyKeys(keys);
    virtualNow += DT_MS;
    const cb = rafCallback;
    rafCallback = null;
    cb();
  }

  function getSnapshot(ticks) {
    const G = sandbox.Game;
    const ship = G.ship;
    let asteroids = 0;
    let alienBullets = 0;
    let shipBullets = 0;
    for (const s of G.sprites) {
      if (!s.visible) continue;
      if (s.name === 'asteroid') asteroids++;
      else if (s.name === 'alienbullet') alienBullets++;
      else if (s.name === 'bullet') shipBullets++;
    }
    const fmt = (n) => Number(n.toFixed(6));
    return {
      ticks,
      fsm_state: G.FSM.state,
      score: Math.round(G.score),
      lives: G.lives,
      total_asteroids_cfg: G.totalAsteroids,
      ship: {
        visible: ship.visible,
        x: fmt(ship.x),
        y: fmt(ship.y),
        rot: fmt(ship.rot),
        vx: fmt(ship.vel.x),
        vy: fmt(ship.vel.y),
      },
      big_alien_visible: Boolean(G.bigAlien && G.bigAlien.visible),
      visible_asteroids: asteroids,
      visible_ship_bullets: shipBullets,
      visible_alien_bullets: alienBullets,
      sprite_count: G.sprites.length,
    };
  }

  return { sandbox, stepFrame, getSnapshot };
}

function baselinePolicy(_sandbox, tick) {
  if (tick === 0) return { left: false, right: false, up: false, space: true };
  return { left: false, right: true, up: false, space: true };
}

function aimDodgePolicy(sandbox, tick) {
  if (tick === 0) return { left: false, right: false, up: false, space: true };
  const G = sandbox.Game;
  const ship = G.ship;
  if (!ship || !ship.visible || G.FSM.state !== 'run') {
    return { left: false, right: false, up: false, space: false };
  }

  const W = G.canvasWidth;
  const H = G.canvasHeight;

  let bestTarget = null;
  let bestTargetDist = Infinity;
  let dangerX = 0;
  let dangerY = 0;
  let dangerCount = 0;

  for (const s of G.sprites) {
    if (!s.visible) continue;
    if (s.name === 'asteroid' || s.name === 'bigalien' || s.name === 'alienbullet') {
      const dx = wrapDelta(ship.x, s.x, W);
      const dy = wrapDelta(ship.y, s.y, H);
      const dist = Math.hypot(dx, dy);

      if (s.name === 'asteroid' || s.name === 'bigalien') {
        // Weight smaller asteroids slightly higher only if very close, prioritize nearest threat
        const r = s.name === 'asteroid' ? s.scale * 10 : 18;
        const effectiveDist = dist - r * 0.5;
        if (effectiveDist < bestTargetDist) {
          bestTargetDist = effectiveDist;
          bestTarget = { s, dx, dy, dist, r };
        }
      }

      const dangerRadius = s.name === 'asteroid' ? s.scale * 10 + 90 : (s.name === 'alienbullet' ? 85 : 100);
      if (dist < dangerRadius && dist > 1e-3) {
        const w = (dangerRadius - dist) / dangerRadius;
        dangerX -= (dx / dist) * w;
        dangerY -= (dy / dist) * w;
        dangerCount++;
      }
    }
  }

  let left = false;
  let right = false;
  let up = false;
  let space = false;

  if (bestTarget) {
    const bulletSpeed = 6;
    const tFlight = Math.min(35, bestTarget.dist / bulletSpeed);
    const relVx = bestTarget.s.vel.x - ship.vel.x;
    const relVy = bestTarget.s.vel.y - ship.vel.y;
    const leadDx = bestTarget.dx + relVx * tFlight;
    const leadDy = bestTarget.dy + relVy * tFlight;
    // In game.js: rot=0 points straight up (0, -1), rad = (rot - 90) * PI/180
    const aimDeg = (Math.atan2(leadDy, leadDx) * 180) / Math.PI + 90;
    const diff = normAngleDeg(aimDeg - ship.rot);

    if (diff < -4) left = true;
    else if (diff > 4) right = true;

    if (Math.abs(diff) < 16) {
      space = true;
    }

    // Dodge thrust when an obstacle is close and thrusting roughly aligns with escape vector
    if (dangerCount > 0) {
      const escDeg = (Math.atan2(dangerY, dangerX) * 180) / Math.PI + 90;
      const escDiff = Math.abs(normAngleDeg(escDeg - ship.rot));
      const speed = Math.hypot(ship.vel.x, ship.vel.y);
      if (escDiff < 60 && speed < 4.5) {
        up = true;
      } else if (bestTarget.dist < bestTarget.r + 65 && escDiff < 90) {
        // Emergency turn toward escape vector if super close
        left = normAngleDeg(escDeg - ship.rot) < 0;
        right = !left;
        up = escDiff < 70;
      }
    } else {
      // Gentle drift damping if moving fast away from target
      const speed = Math.hypot(ship.vel.x, ship.vel.y);
      if (speed > 2.2) {
        const brakeDeg = (Math.atan2(-ship.vel.y, -ship.vel.x) * 180) / Math.PI + 90;
        if (Math.abs(normAngleDeg(brakeDeg - ship.rot)) < 30) {
          up = true;
        }
      }
    }
  }

  return { left, right, up, space };
}

function hashSnapshot(snapshot, actionCount) {
  const payload = JSON.stringify({ ...snapshot, action_count: actionCount });
  return `sha256:${crypto.createHash('sha256').update(payload).digest('hex')}`;
}

function runEpisode({ fontCode, gameCode, seed, maxTicks, policyFn, replayActions }) {
  const harness = createHeadlessHarness(fontCode, gameCode, seed);
  const actions = [];
  let ticks = 0;

  while (ticks < maxTicks) {
    const keys = replayActions ? decodeAction(replayActions[ticks]) : policyFn(harness.sandbox, ticks);
    actions.push(encodeAction(keys));
    harness.stepFrame(keys);
    ticks++;
    if (harness.sandbox.Game.FSM.state === 'end_game') {
      break;
    }
    if (replayActions && ticks >= replayActions.length) {
      break;
    }
  }

  const snapshot = harness.getSnapshot(ticks);
  const determinismHash = hashSnapshot(snapshot, actions.length);
  return { actions, snapshot, determinismHash };
}

function runVerifiedAgent({ name, agentId, fontCode, gameCode, sha, seed, maxTicks, policyFn }) {
  const run1 = runEpisode({ fontCode, gameCode, seed, maxTicks, policyFn, replayActions: null });
  const run2 = runEpisode({ fontCode, gameCode, seed, maxTicks, policyFn: null, replayActions: run1.actions });

  const matched =
    run1.determinismHash === run2.determinismHash &&
    run1.snapshot.score === run2.snapshot.score &&
    run1.snapshot.ticks === run2.snapshot.ticks;

  if (!matched) {
    throw new Error(
      `Determinism check FAILED for ${agentId}: run1=${run1.determinismHash} (score=${run1.snapshot.score}) vs run2=${run2.determinismHash} (score=${run2.snapshot.score})`
    );
  }

  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: sha,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.snapshot.score,
    frames_or_moves: run1.snapshot.ticks,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: run1.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Headless Node ${process.version} vm adapter running unmodified dmcinnes/HTML5-Asteroids game.js with $.browser.mozilla=true (real pointInPolygon collisions), virtual ${TICK_RATE_HZ}Hz clock, seeded Math.random(${seed}), and full input-trace replay double-run verification.`,
    extra: {
      upstream_repo: 'https://github.com/dmcinnes/HTML5-Asteroids',
      license: 'MIT',
      canvas_size: [CANVAS_WIDTH, CANVAS_HEIGHT],
      max_ticks: maxTicks,
      final_state: run1.snapshot,
      double_run_replay_verified: true,
      policy_name: name,
    },
  };

  const outPath = path.join(RUNS_DIR, `ext_asteroids_${name}_seed${seed}.json`);
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { outPath, record };
}

function main() {
  const seed = Number(process.env.ASTEROIDS_SEED || DEFAULT_SEED);
  const maxTicks = Number(process.env.ASTEROIDS_MAX_TICKS || DEFAULT_MAX_TICKS);
  const { gamePath, fontPath, sha } = verifyUpstreamSha(UPSTREAM_DIR);
  const fontCode = fs.readFileSync(fontPath, 'utf8');
  const gameCode = fs.readFileSync(gamePath, 'utf8');

  const results = [
    runVerifiedAgent({
      name: 'baseline_spin_shoot',
      agentId: 'ext_asteroids_baseline_spin_shoot',
      fontCode,
      gameCode,
      sha,
      seed,
      maxTicks,
      policyFn: baselinePolicy,
    }),
    runVerifiedAgent({
      name: 'aim_dodge_solver',
      agentId: 'ext_asteroids_aim_dodge_solver',
      fontCode,
      gameCode,
      sha,
      seed,
      maxTicks,
      policyFn: aimDodgePolicy,
    }),
  ];

  for (const { outPath, record } of results) {
    console.log(
      JSON.stringify({
        agent_id: record.agent_id,
        out: outPath,
        score: record.final_score,
        frames: record.frames_or_moves,
        fsm_state: record.extra.final_state.fsm_state,
        lives: record.extra.final_state.lives,
        asteroids_left: record.extra.final_state.visible_asteroids,
        determinism_hash: record.determinism_hash,
        verified_double_run: record.verified_double_run,
      })
    );
  }
}

main();
