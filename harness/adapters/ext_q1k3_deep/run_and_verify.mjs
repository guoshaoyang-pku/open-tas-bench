// ext_q1k3_deep: Longer deterministic 60 Hz Puppeteer WebGL combat / exit-reach probe
// on phoboslab/q1k3 (MIT) map m1 (game_map_index = 0).
//
// Reuses harness/adapters/ext_web/q1k3_runner/q1k3_runner.mjs READ-ONLY as the reference
// determinism contract (Mulberry32 Math.random, virtualized rAF/setTimeout/clearTimeout,
// fixed 60 Hz dt = 1000/60 ms, real input.js event dispatch, SwiftShader WebGL readPixels).
//
// Reads upstream source from /tmp/open-tas-external-check/q1k3 and pre-packed assets from
// /tmp/q1k3-ext-smoke-build/{l,m}.
//
// Strict isolation: writes ONLY under:
//   - harness/adapters/ext_q1k3_deep/
//   - submissions/runs/ext_q1k3_deep_*.json

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const REF_RUNNER = path.join(REPO_ROOT, 'harness', 'adapters', 'ext_web', 'q1k3_runner', 'q1k3_runner.mjs');

const REPO_DIR = process.env.Q1K3_REPO_DIR || '/tmp/open-tas-external-check/q1k3';
const BUILD_DIR = process.env.Q1K3_BUILD_DIR || '/tmp/q1k3-ext-smoke-build';
const UPSTREAM_REPO = 'phoboslab/q1k3';
const GAME_ID = 'ext_q1k3_deep';
const LEVEL_ID = 'm1';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const RNG_SEED = 0x51314b33; // 1362185011 ("Q1K3")
const HORIZON_FRAMES = Number(process.env.Q1K3_DEEP_HORIZON_FRAMES || 1200);
const PIXEL_CHECKPOINT_INTERVAL = 120;

// Action bitmask encoding (per 60 Hz frame)
const ACT_NONE = 0;
const ACT_W = 1;       // Forward  (KeyW)
const ACT_A = 2;       // Left     (KeyA)
const ACT_S = 4;       // Back     (KeyS)
const ACT_D = 8;       // Right    (KeyD)
const ACT_JUMP = 16;   // Jump     (Space)
const ACT_FIRE = 32;   // Fire     (Mouse button 0)

function sha256Hex(input) {
  return 'sha256:' + crypto.createHash('sha256').update(input).digest('hex');
}

function getUpstreamCommit() {
  try {
    return execFileSync('git', ['-C', REPO_DIR, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return '8ee934856c3f5de3c584724b9dd554314a911694';
  }
}

function getRefRunnerHash() {
  try {
    return sha256Hex(fs.readFileSync(REF_RUNNER));
  } catch {
    return null;
  }
}

function resolvePuppeteerPath() {
  const require = createRequire(import.meta.url);
  try {
    return require.resolve('puppeteer');
  } catch {
    const out = execFileSync(
      process.execPath,
      ['-e', "console.log(require.resolve('puppeteer'))"],
      { cwd: process.env.HOME || '/', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
    if (out) return out;
    throw new Error('Could not resolve puppeteer module');
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (pathname === '/') pathname = '/index.html';

      let filePath = null;
      if (pathname === '/build/l' || pathname === '/build/m') {
        filePath = path.join(BUILD_DIR, path.basename(pathname));
      } else if (pathname === '/index.html' || pathname.startsWith('/source/')) {
        filePath = path.join(REPO_DIR, pathname);
      } else {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const resolved = path.resolve(filePath);
      const allowed =
        resolved.startsWith(path.resolve(REPO_DIR) + path.sep) ||
        resolved.startsWith(path.resolve(BUILD_DIR) + path.sep);
      if (!allowed || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(resolved).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/index.html` });
    });
  });
}

function makeScriptedStrafeShootTape(horizon) {
  // Open-loop 1200-frame baseline: hold W, alternate A/D strafe every 90 frames,
  // jump every 180 frames, fire shotgun burst every 60 frames. No mouse look.
  const tape = new Array(horizon);
  for (let i = 0; i < horizon; i++) {
    let mask = ACT_W;
    const strafePhase = Math.floor(i / 90) % 2;
    mask |= strafePhase === 0 ? ACT_A : ACT_D;
    if (i > 0 && i % 180 < 8) mask |= ACT_JUMP;
    if (i >= 10 && (i - 10) % 60 < 6) mask |= ACT_FIRE;
    tape[i] = mask;
  }
  return tape;
}

function findFirstDrift(arr1, arr2) {
  const n = Math.min(arr1.length, arr2.length);
  for (let i = 0; i < n; i++) {
    if (arr1[i] !== arr2[i]) return i;
  }
  return arr1.length !== arr2.length ? n : -1;
}

const LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];

async function initDeterministicPage(browser, url, seed) {
  const page = await browser.newPage();
  await page.setViewport({ width: 640, height: 360 });

  const pageErrors = [];
  const consoleErrors = [];
  const httpErrors = [];

  page.on('pageerror', (err) => pageErrors.push(String(err.stack || err.message || err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) httpErrors.push({ status: res.status(), url: res.url() });
  });

  await page.evaluateOnNewDocument((rngSeed) => {
    let state = rngSeed >>> 0;
    window.__rngCalls = 0;
    Math.random = () => {
      window.__rngCalls++;
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    window.__virtualTimeMs = 0;
    let nextRafId = 1;
    let rafQueue = [];
    let nextTimerId = 1;
    const timers = new Map();

    window.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    };

    window.setTimeout = (fn, delay = 0, ...args) => {
      const id = nextTimerId++;
      const due = window.__virtualTimeMs + Math.max(0, Number(delay) || 0);
      timers.set(id, { id, due, fn, args });
      return id;
    };
    window.clearTimeout = (id) => {
      timers.delete(id);
    };

    window.__pendingRafCount = () => rafQueue.length;
    window.__pendingTimerCount = () => timers.size;
    window.__timersFiredCount = 0;
    window.__rafExecutedCount = 0;

    window.__flushDueTimers = () => {
      while (true) {
        let best = null;
        for (const t of timers.values()) {
          if (t.due <= window.__virtualTimeMs) {
            if (!best || t.due < best.due || (t.due === best.due && t.id < best.id)) {
              best = t;
            }
          }
        }
        if (!best) break;
        timers.delete(best.id);
        window.__timersFiredCount++;
        if (typeof best.fn === 'function') {
          best.fn(...best.args);
        }
      }
    };

    window.__stepOneFrame = (nextTimeMs) => {
      window.__virtualTimeMs = nextTimeMs;
      window.__flushDueTimers();
      const batch = rafQueue;
      rafQueue = [];
      for (const item of batch) {
        window.__rafExecutedCount++;
        item.cb(nextTimeMs);
      }
    };

    if (Element.prototype.requestPointerLock) {
      Element.prototype.requestPointerLock = () => {};
    }
    if (Element.prototype.requestFullscreen) {
      Element.prototype.requestFullscreen = () => Promise.resolve();
    }
  }, seed);

  await page.goto(url, { waitUntil: 'networkidle0', timeout: 20000 });
  await page.waitForFunction(
    () =>
      typeof map_data !== 'undefined' &&
      Array.isArray(map_data) &&
      typeof model_data !== 'undefined' &&
      Array.isArray(model_data) &&
      window.__pendingRafCount() > 0 &&
      typeof g !== 'undefined' &&
      typeof g.onclick === 'function',
    { timeout: 15000 }
  );

  return { page, pageErrors, consoleErrors, httpErrors };
}

async function executeInPage({ page, mode, tape, horizon, dtMs, pixelInterval }) {
  return page.evaluate(async (cfg) => {
    const { mode: runMode, tape: inputTape, horizon: nFrames, dtMsVal, pxInterval } = cfg;

    function getExitTrigger() {
      if (typeof game_entities === 'undefined' || !Array.isArray(game_entities)) return null;
      for (const e of game_entities) {
        if (e && e.constructor && e.constructor.name === 'entity_trigger_level_t') {
          return { x: e.p.x, y: e.p.y, z: e.p.z, dead: e._dead ? 1 : 0 };
        }
      }
      return null;
    }

    function dist3(a, b) {
      if (!a || !b) return null;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    function captureSimState() {
      const p = typeof game_entity_player !== 'undefined' ? game_entity_player : null;
      const enemies = (typeof game_entities_enemies !== 'undefined' && Array.isArray(game_entities_enemies))
        ? game_entities_enemies
        : [];
      const ents = (typeof game_entities !== 'undefined' && Array.isArray(game_entities))
        ? game_entities
        : [];
      const exitT = getExitTrigger();
      return {
        map_index: typeof game_map_index !== 'undefined' ? game_map_index : null,
        game_time: typeof game_time !== 'undefined' ? game_time : null,
        game_tick: typeof game_tick !== 'undefined' ? game_tick : null,
        rng_calls: window.__rngCalls,
        timers_fired: window.__timersFiredCount,
        entity_count: ents.length,
        enemy_count: enemies.length,
        enemy_alive_count: enemies.reduce((acc, e) => acc + (e && !e._dead ? 1 : 0), 0),
        friendly_count: (typeof game_entities_friendly !== 'undefined' && Array.isArray(game_entities_friendly))
          ? game_entities_friendly.length : 0,
        exit_trigger: exitT,
        player: p ? {
          dead: p._dead ? 1 : 0,
          x: p.p.x, y: p.p.y, z: p.p.z,
          vx: p.v.x, vy: p.v.y, vz: p.v.z,
          ax: p.a.x, ay: p.a.y, az: p.a.z,
          yaw: p._yaw, pitch: p._pitch,
          health: p._health,
          on_ground: p._on_ground ? 1 : 0,
          can_jump: p._can_jump ? 1 : 0,
          can_shoot_at: p._can_shoot_at,
          weapon_index: p._weapon_index,
          bob: p._bob,
          stepped_up_at: p._stepped_up_at || 0,
        } : null,
        camera: typeof r_camera !== 'undefined' ? {
          x: r_camera.x, y: r_camera.y, z: r_camera.z,
          yaw: typeof r_camera_yaw !== 'undefined' ? r_camera_yaw : null,
          pitch: typeof r_camera_pitch !== 'undefined' ? r_camera_pitch : null,
        } : null,
        entities: ents.map((e) => ({
          cls: e && e.constructor ? e.constructor.name : '',
          dead: e && e._dead ? 1 : 0,
          x: e && e.p ? e.p.x : 0,
          y: e && e.p ? e.p.y : 0,
          z: e && e.p ? e.p.z : 0,
          vx: e && e.v ? e.v.x : 0,
          vy: e && e.v ? e.v.y : 0,
          vz: e && e.v ? e.v.z : 0,
          health: e && typeof e._health === 'number' ? e._health : null,
        })),
      };
    }

    async function capturePixelHash() {
      const canvas = document.querySelector('canvas');
      const w = canvas.width;
      const h = canvas.height;
      const glCtx = typeof gl !== 'undefined' && gl
        ? gl
        : (canvas.getContext('webgl2') || canvas.getContext('webgl'));
      const buf = new Uint8Array(w * h * 4);
      glCtx.readPixels(0, 0, w, h, glCtx.RGBA, glCtx.UNSIGNED_BYTE, buf);

      let nonBlack = 0;
      let sumR = 0, sumG = 0, sumB = 0;
      const total = w * h;
      const step = Math.max(1, Math.floor(total / 2000));
      let sampled = 0;
      for (let p = 0; p < total; p += step) {
        const i = p * 4;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        sumR += r; sumG += g; sumB += b;
        if (r || g || b) nonBlack++;
        sampled++;
      }

      const digest = await crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return {
        sha256: 'sha256:' + hex,
        width: w,
        height: h,
        gl_error: glCtx.getError(),
        non_black_sampled: nonBlack,
        sampled_pixels: sampled,
        avg_rgb: [
          Math.round((sumR / sampled) * 100) / 100,
          Math.round((sumG / sampled) * 100) / 100,
          Math.round((sumB / sampled) * 100) / 100,
        ],
      };
    }

    let prevMask = 0;
    const KEY_BITS = [
      [1, 'KeyW'],
      [2, 'KeyA'],
      [4, 'KeyS'],
      [8, 'KeyD'],
      [16, 'Space'],
    ];

    function applyAction(mask, mouseDx) {
      for (const [bit, code] of KEY_BITS) {
        const was = (prevMask & bit) !== 0;
        const now = (mask & bit) !== 0;
        if (was !== now) {
          const ev = new KeyboardEvent(now ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true });
          document.dispatchEvent(ev);
        }
      }
      const wasFire = (prevMask & 32) !== 0;
      const nowFire = (mask & 32) !== 0;
      if (wasFire !== nowFire) {
        const ev = new MouseEvent(nowFire ? 'mousedown' : 'mouseup', { button: 0, bubbles: true, cancelable: true });
        c.dispatchEvent(ev);
      }
      if (mouseDx !== 0) {
        const ev = new MouseEvent('mousemove', { movementX: mouseDx, movementY: 0, bubbles: true, cancelable: true });
        c.dispatchEvent(ev);
      }
      prevMask = mask;
    }

    function normalizeAngle(a) {
      let x = a;
      while (x > Math.PI) x -= Math.PI * 2;
      while (x < -Math.PI) x += Math.PI * 2;
      return x;
    }

    // Step 1 title frame deterministically at t = 1 * dt
    window.__stepOneFrame(1 * dtMsVal);
    // Start game via g.onclick()
    g.onclick();
    // Step 1 transition frame at t = 2 * dt
    window.__stepOneFrame(2 * dtMsVal);

    const startState = captureSimState();
    const exitPos = startState.exit_trigger ? { x: startState.exit_trigger.x, y: startState.exit_trigger.y, z: startState.exit_trigger.z } : null;
    const rngAfterStart = window.__rngCalls;
    const frameSnapshots = [];
    const pixelCheckpoints = [];
    const recordedActions = [];

    let shotsDetected = 0;
    let prevCanShootAt = startState.player ? startState.player.can_shoot_at : 0;
    let minHealth = startState.player ? startState.player.health : 100;
    let minDistToExit = (startState.player && exitPos) ? dist3(startState.player, exitPos) : null;
    let maxXZDist = 0;
    let levelExitReached = false;
    let exitFrame = -1;
    let playerDied = false;
    let deathFrame = -1;

    // Reactive controller state
    const sens = (typeof m !== 'undefined' && m && Number(m.value)) ? Number(m.value) * 0.00015 : 0.00015;
    const posHistory = [];
    let stuckCooldown = 0;
    let strafeSign = 1; // 1 = A (left), -1 = D (right)
    let sweepDir = 1;
    let lastPos = startState.player ? { x: startState.player.x, z: startState.player.z } : { x: 0, z: 0 };

    const totalFrames = runMode === 'reactive' ? nFrames : inputTape.length;

    for (let i = 0; i < totalFrames; i++) {
      let mask = 0;
      let mouseDx = 0;

      if (runMode === 'reactive') {
        const p = typeof game_entity_player !== 'undefined' ? game_entity_player : null;
        if (p && !p._dead) {
          posHistory.push({ x: p.p.x, z: p.p.z });
          if (posHistory.length > 24) posHistory.shift();

          // Check if stuck (small XZ movement over last 24 frames)
          if (posHistory.length === 24) {
            const old = posHistory[0];
            const moved = Math.hypot(p.p.x - old.x, p.p.z - old.z);
            if (moved < 14 && stuckCooldown === 0) {
              stuckCooldown = 42;
              strafeSign = -strafeSign;
              sweepDir = -sweepDir;
            }
          }
          if (stuckCooldown > 0) stuckCooldown--;

          // Find nearest alive enemy
          let bestEnemy = null;
          let bestEnemyDist = Infinity;
          if (typeof game_entities_enemies !== 'undefined' && Array.isArray(game_entities_enemies)) {
            for (const e of game_entities_enemies) {
              if (!e || e._dead) continue;
              const d = Math.hypot(e.p.x - p.p.x, e.p.z - p.p.z);
              if (d < bestEnemyDist) {
                bestEnemyDist = d;
                bestEnemy = e;
              }
            }
          }

          // Choose aim target: nearby enemy if within 480 XZ, else exit trigger
          const curExit = getExitTrigger();
          let targetX = curExit ? curExit.x : p.p.x;
          let targetZ = curExit ? curExit.z : p.p.z + 100;
          let combatTarget = false;
          if (bestEnemy && bestEnemyDist < 480) {
            targetX = bestEnemy.p.x;
            targetZ = bestEnemy.p.z;
            combatTarget = true;
          }

          // In q1k3, vec3_rotate_y(vec3(0,0,1), yaw) -> (sin(yaw), 0, cos(yaw))
          // Let's double check with atan2(dx, dz) vs atan2(-dx, dz) dynamically using forward sign
          const dx = targetX - p.p.x;
          const dz = targetZ - p.p.z;
          const desiredYaw = Math.atan2(dx, dz);
          let err = normalizeAngle(desiredYaw - p._yaw);

          if (stuckCooldown > 18) {
            // Unstick maneuver: strafe + jump + steady turn
            mask |= 1; // W
            mask |= strafeSign > 0 ? 2 : 8; // A or D
            if (stuckCooldown % 16 < 4) mask |= 16; // Jump
            mouseDx = Math.round(sweepDir * 18);
          } else {
            // Smooth aim steering (clamp delta yaw per frame)
            const maxStepRad = 0.09;
            const stepRad = Math.max(-maxStepRad, Math.min(maxStepRad, err * 0.45));
            mouseDx = Math.round(stepRad / sens);
            mouseDx = Math.max(-45, Math.min(45, mouseDx));

            // Forward + rhythmic strafing during combat
            mask |= 1; // W
            const strafePhase = Math.floor(i / 45) % 2;
            mask |= ((strafePhase === 0 ? strafeSign : -strafeSign) > 0) ? 2 : 8;
            if (i % 150 < 4) mask |= 16; // periodic hop
          }

          // Fire whenever weapon ready and either enemy roughly ahead or suppressive burst
          const shootWait = p._can_shoot_at - game_time;
          if (shootWait < 0.02) {
            if (combatTarget && Math.abs(err) < 0.55) {
              mask |= 32;
            } else if (i >= 10 && (i - 10) % 60 < 5) {
              mask |= 32;
            }
          }
        }
        recordedActions.push([mask, mouseDx]);
      } else {
        const entry = inputTape[i];
        if (Array.isArray(entry)) {
          mask = entry[0] | 0;
          mouseDx = entry[1] | 0;
        } else {
          mask = entry | 0;
          mouseDx = 0;
        }
        recordedActions.push(entry);
      }

      applyAction(mask, mouseDx);
      window.__stepOneFrame((i + 3) * dtMsVal);

      const st = captureSimState();
      frameSnapshots.push(JSON.stringify(st));

      if (st.player) {
        if (st.player.can_shoot_at > prevCanShootAt) {
          shotsDetected++;
          prevCanShootAt = st.player.can_shoot_at;
        }
        if (typeof st.player.health === 'number' && st.player.health < minHealth) {
          minHealth = st.player.health;
        }
        if (st.player.dead && !playerDied) {
          playerDied = true;
          deathFrame = i + 1;
        }
        if (startState.player) {
          const xz = Math.hypot(st.player.x - startState.player.x, st.player.z - startState.player.z);
          if (xz > maxXZDist) maxXZDist = xz;
        }
        if (exitPos && st.map_index === 0) {
          const dExit = dist3(st.player, exitPos);
          if (dExit !== null && (minDistToExit === null || dExit < minDistToExit)) {
            minDistToExit = dExit;
          }
        }
      }

      if (st.map_index !== 0 && !levelExitReached) {
        levelExitReached = true;
        exitFrame = i + 1;
        minDistToExit = 0;
      }

      const isCheckpoint = (i === 0) || ((i + 1) % pxInterval === 0) || (i === totalFrames - 1);
      if (isCheckpoint) {
        const px = await capturePixelHash();
        pixelCheckpoints.push({ frame: i + 1, ...px });
      }
    }

    applyAction(0, 0);

    const finalState = captureSimState();
    return {
      startState,
      finalState,
      exitPos,
      rngAfterStart,
      shotsDetected,
      minHealth,
      minDistToExit,
      maxXZDist,
      levelExitReached,
      exitFrame,
      playerDied,
      deathFrame,
      recordedActions,
      frameSnapshots,
      pixelCheckpoints,
      rafExecuted: window.__rafExecutedCount,
      timersFired: window.__timersFiredCount,
      pendingTimers: window.__pendingTimerCount(),
      assetCounts: {
        maps: map_data.length,
        models: model_data.length,
      },
      runFrameIsGameRun: typeof run_frame !== 'undefined' && typeof game_run !== 'undefined' && run_frame === game_run,
    };
  }, { mode, tape, horizon, dtMsVal: DT_MS, pxInterval: pixelInterval });
}

async function runOnce(puppeteer, url, { mode, tape, horizon, seed, pixelInterval }) {
  let browser;
  try {
    browser = await puppeteer.launch({ headless: 'new', args: LAUNCH_ARGS });
    const { page, pageErrors, consoleErrors, httpErrors } = await initDeterministicPage(browser, url, seed);
    const t0 = performance.now();
    const runData = await executeInPage({ page, mode, tape, horizon, dtMs: DT_MS, pixelInterval });
    const wallMs = Number((performance.now() - t0).toFixed(2));

    const frameHashes = runData.frameSnapshots.map((s) => sha256Hex(s));
    const simTrajectoryHash = sha256Hex(frameHashes.join('\n'));
    const simFinalHash = sha256Hex(JSON.stringify(runData.finalState));
    const startStateHash = sha256Hex(JSON.stringify(runData.startState));

    const startP = runData.startState.player;
    const endP = runData.finalState.player;
    const exitPos = runData.exitPos;
    const posDelta = (startP && endP)
      ? [
          Number((endP.x - startP.x).toFixed(4)),
          Number((endP.y - startP.y).toFixed(4)),
          Number((endP.z - startP.z).toFixed(4)),
        ]
      : null;
    const distMovedXZ = (startP && endP)
      ? Number(Math.hypot(endP.x - startP.x, endP.z - startP.z).toFixed(4))
      : 0;
    const startDistToExit = (startP && exitPos)
      ? Number(Math.hypot(exitPos.x - startP.x, exitPos.y - startP.y, exitPos.z - startP.z).toFixed(4))
      : null;
    const finalDistToExit = (endP && exitPos && !runData.levelExitReached)
      ? Number(Math.hypot(exitPos.x - endP.x, exitPos.y - endP.y, exitPos.z - endP.z).toFixed(4))
      : (runData.levelExitReached ? 0 : null);

    return {
      wallMs,
      frames: runData.recordedActions.length,
      fps: Number((runData.recordedActions.length / (wallMs / 1000)).toFixed(2)),
      pageErrors,
      consoleErrors,
      httpErrors,
      runFrameIsGameRun: runData.runFrameIsGameRun,
      assetCounts: runData.assetCounts,
      rngAfterStart: runData.rngAfterStart,
      rngFinal: runData.finalState.rng_calls,
      rafExecuted: runData.rafExecuted,
      timersFired: runData.timersFired,
      pendingTimers: runData.pendingTimers,
      shotsDetected: runData.shotsDetected,
      minHealth: runData.minHealth,
      startDistToExit,
      minDistToExit: runData.minDistToExit !== null ? Number(runData.minDistToExit.toFixed(4)) : null,
      finalDistToExit,
      maxXZDist: Number(runData.maxXZDist.toFixed(4)),
      exitPos,
      levelExitReached: runData.levelExitReached,
      exitFrame: runData.exitFrame,
      playerDied: runData.playerDied,
      deathFrame: runData.deathFrame,
      recordedActions: runData.recordedActions,
      startStateHash,
      simFinalHash,
      simTrajectoryHash,
      frameHashes,
      pixelCheckpoints: runData.pixelCheckpoints,
      pixelFinalHash: runData.pixelCheckpoints[runData.pixelCheckpoints.length - 1]?.sha256 || null,
      startPlayer: startP,
      finalPlayer: endP,
      startEnemyAlive: runData.startState.enemy_alive_count,
      finalEnemyAlive: runData.finalState.enemy_alive_count,
      startEntityCount: runData.startState.entity_count,
      finalEntityCount: runData.finalState.entity_count,
      finalGameTime: runData.finalState.game_time,
      finalMapIndex: runData.finalState.map_index,
      posDelta,
      distMovedXZ,
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function doubleRunVerifyTape(name, puppeteer, url, actions, seed, pixelInterval) {
  const r1 = await runOnce(puppeteer, url, { mode: 'tape', tape: actions, horizon: actions.length, seed, pixelInterval });
  const r2 = await runOnce(puppeteer, url, { mode: 'tape', tape: actions, horizon: actions.length, seed, pixelInterval });

  const simFinalMatch = r1.simFinalHash === r2.simFinalHash;
  const simTrajectoryMatch = r1.simTrajectoryHash === r2.simTrajectoryHash;
  const firstSimDriftFrame = findFirstDrift(r1.frameHashes, r2.frameHashes);
  const rngMatch = r1.rngFinal === r2.rngFinal;
  const timersMatch = r1.timersFired === r2.timersFired;

  const pxHashes1 = r1.pixelCheckpoints.map((p) => p.sha256);
  const pxHashes2 = r2.pixelCheckpoints.map((p) => p.sha256);
  const pxMatch = pxHashes1.length === pxHashes2.length &&
    pxHashes1.every((h, i) => h === pxHashes2[i]);
  const pxFinalMatch = r1.pixelFinalHash === r2.pixelFinalHash;
  const firstPxDriftIdx = findFirstDrift(pxHashes1, pxHashes2);
  const firstPxDriftFrame = firstPxDriftIdx >= 0 ? r1.pixelCheckpoints[firstPxDriftIdx]?.frame : -1;

  const enemiesKilled = Math.max(0, (r1.startEnemyAlive ?? 0) - (r1.finalEnemyAlive ?? 0));

  return {
    name,
    solved: r1.levelExitReached,
    sim_verified_double_run: simFinalMatch && simTrajectoryMatch && rngMatch && timersMatch,
    sim_final_match: simFinalMatch,
    sim_trajectory_match: simTrajectoryMatch,
    first_sim_drift_frame: firstSimDriftFrame,
    rng_match: rngMatch,
    timers_match: timersMatch,
    pixel_verified_double_run: pxMatch,
    pixel_final_match: pxFinalMatch,
    first_pixel_drift_frame: firstPxDriftFrame,
    pixel_checkpoints_run1: r1.pixelCheckpoints,
    pixel_checkpoints_run2: r2.pixelCheckpoints,
    run1: {
      wall_ms: r1.wallMs,
      fps: r1.fps,
      frames: r1.frames,
      page_errors: r1.pageErrors,
      console_errors: r1.consoleErrors,
      http_errors: r1.httpErrors,
      run_frame_is_game_run: r1.runFrameIsGameRun,
      asset_counts: r1.assetCounts,
      rng_after_start: r1.rngAfterStart,
      rng_final: r1.rngFinal,
      raf_executed: r1.rafExecuted,
      timers_fired: r1.timersFired,
      pending_timers: r1.pendingTimers,
      shots_detected: r1.shotsDetected,
      enemies_killed: enemiesKilled,
      start_enemy_alive: r1.startEnemyAlive,
      final_enemy_alive: r1.finalEnemyAlive,
      start_entity_count: r1.startEntityCount,
      final_entity_count: r1.finalEntityCount,
      start_player: r1.startPlayer,
      final_player: r1.finalPlayer,
      min_player_health: r1.minHealth,
      player_died: r1.playerDied,
      death_frame: r1.deathFrame,
      exit_pos: r1.exitPos,
      level_exit_reached: r1.levelExitReached,
      exit_frame: r1.exitFrame,
      start_dist_to_exit: r1.startDistToExit,
      min_dist_to_exit: r1.minDistToExit,
      final_dist_to_exit: r1.finalDistToExit,
      max_xz_dist: r1.maxXZDist,
      pos_delta: r1.posDelta,
      dist_moved_xz: r1.distMovedXZ,
      final_game_time: r1.finalGameTime,
      final_map_index: r1.finalMapIndex,
      start_state_hash: r1.startStateHash,
      sim_final_hash: r1.simFinalHash,
      sim_trajectory_hash: r1.simTrajectoryHash,
      pixel_final_hash: r1.pixelFinalHash,
    },
    run2: {
      wall_ms: r2.wallMs,
      fps: r2.fps,
      sim_final_hash: r2.simFinalHash,
      sim_trajectory_hash: r2.simTrajectoryHash,
      pixel_final_hash: r2.pixelFinalHash,
      rng_final: r2.rngFinal,
      timers_fired: r2.timersFired,
      shots_detected: r2.shotsDetected,
      dist_moved_xz: r2.distMovedXZ,
      page_errors: r2.pageErrors,
      console_errors: r2.consoleErrors,
      http_errors: r2.httpErrors,
    },
  };
}

function buildReplayJson({ agentId, commitSha, refRunnerHash, actionEncoding, actions, verification, notes }) {
  const r1 = verification.run1;
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: commitSha,
    level_id: LEVEL_ID,
    rng_seed: RNG_SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.min_dist_to_exit !== null ? Number((r1.start_dist_to_exit - r1.min_dist_to_exit).toFixed(4)) : r1.dist_moved_xz,
    frames_or_moves: r1.frames,
    metric_label: 'exit_progress_units',
    higher_is_better: true,
    determinism_hash: r1.sim_final_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verification.sim_verified_double_run,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: 'MIT (audio Sonant-X zlib)',
      reference_runner: 'harness/adapters/ext_web/q1k3_runner/q1k3_runner.mjs (read-only)',
      reference_runner_sha256: refRunnerHash,
      runtime: 'headless_puppeteer_swiftshader_webgl',
      win_condition: 'entity_trigger_level_t reached (vec3_dist < 64 -> game_map_index > 0)',
      solved: verification.solved,
      level_exit_reached: r1.level_exit_reached,
      exit_frame: r1.exit_frame,
      exit_pos: r1.exit_pos,
      start_dist_to_exit: r1.start_dist_to_exit,
      min_dist_to_exit: r1.min_dist_to_exit,
      final_dist_to_exit: r1.final_dist_to_exit,
      action_encoding: actionEncoding,
      sim_trajectory_hash: r1.sim_trajectory_hash,
      start_state_hash: r1.start_state_hash,
      pixel_verified_double_run: verification.pixel_verified_double_run,
      pixel_final_hash: r1.pixel_final_hash,
      first_pixel_drift_frame: verification.first_pixel_drift_frame,
      first_sim_drift_frame: verification.first_sim_drift_frame,
      rng_final: r1.rng_final,
      timers_fired: r1.timers_fired,
      shots_detected: r1.shots_detected,
      enemies_killed: r1.enemies_killed,
      start_enemy_alive: r1.start_enemy_alive,
      final_enemy_alive: r1.final_enemy_alive,
      start_player_pos: r1.start_player ? [r1.start_player.x, r1.start_player.y, r1.start_player.z] : null,
      final_player_pos: r1.final_player ? [r1.final_player.x, r1.final_player.y, r1.final_player.z] : null,
      pos_delta: r1.pos_delta,
      dist_moved_xz: r1.dist_moved_xz,
      max_xz_dist: r1.max_xz_dist,
      start_player_health: r1.start_player ? r1.start_player.health : null,
      final_player_health: r1.final_player ? r1.final_player.health : null,
      min_player_health: r1.min_player_health,
      player_died: r1.player_died,
      death_frame: r1.death_frame,
      final_game_time: r1.final_game_time,
      run1_wall_ms: r1.wall_ms,
      run2_wall_ms: verification.run2.wall_ms,
      fps_run1: r1.fps,
    },
  };
}

function summarizeProbe(p) {
  const r1 = p.run1;
  return {
    name: p.name,
    solved: p.solved,
    sim_verified_double_run: p.sim_verified_double_run,
    sim_final_match: p.sim_final_match,
    sim_trajectory_match: p.sim_trajectory_match,
    first_sim_drift_frame: p.first_sim_drift_frame,
    pixel_verified_double_run: p.pixel_verified_double_run,
    pixel_final_match: p.pixel_final_match,
    first_pixel_drift_frame: p.first_pixel_drift_frame,
    frames: r1.frames,
    game_time_s: Number((r1.final_game_time || 0).toFixed(4)),
    wall_ms_run1: r1.wall_ms,
    wall_ms_run2: p.run2.wall_ms,
    fps_run1: r1.fps,
    shots_fired: r1.shots_detected,
    enemies_killed: r1.enemies_killed,
    start_enemy_alive: r1.start_enemy_alive,
    final_enemy_alive: r1.final_enemy_alive,
    start_player_health: r1.start_player?.health ?? null,
    final_player_health: r1.final_player?.health ?? null,
    min_player_health: r1.min_player_health,
    player_died: r1.player_died,
    death_frame: r1.death_frame,
    pos_delta: r1.pos_delta,
    dist_moved_xz: r1.dist_moved_xz,
    max_xz_dist: r1.max_xz_dist,
    exit_pos: r1.exit_pos,
    start_dist_to_exit: r1.start_dist_to_exit,
    min_dist_to_exit: r1.min_dist_to_exit,
    final_dist_to_exit: r1.final_dist_to_exit,
    level_exit_reached: r1.level_exit_reached,
    exit_frame: r1.exit_frame,
    timers_fired: r1.timers_fired,
    rng_final: r1.rng_final,
    page_errors: r1.page_errors.length,
    console_errors: r1.console_errors.length,
    http_errors: r1.http_errors.length,
    sim_final_hash: r1.sim_final_hash,
    sim_trajectory_hash: r1.sim_trajectory_hash,
    pixel_final_hash: r1.pixel_final_hash,
    pixel_checkpoint_count: p.pixel_checkpoints_run1.length,
  };
}

async function main() {
  const commitSha = getUpstreamCommit();
  const refRunnerHash = getRefRunnerHash();
  const pupPath = resolvePuppeteerPath();
  const pupMod = await import(pathToFileURL(pupPath).href);
  const puppeteer = pupMod.default || pupMod;

  const { server, url } = await startStaticServer();
  const summary = {
    schema: 'open-tas-bench/ext_q1k3_deep/1.0',
    checked_at: new Date().toISOString(),
    upstream_repo: UPSTREAM_REPO,
    commit_sha: commitSha,
    level_id: LEVEL_ID,
    win_condition: 'entity_trigger_level_t reached (vec3_dist < 64 -> game_map_index > 0)',
    repo_dir: REPO_DIR,
    build_dir: BUILD_DIR,
    reference_runner: 'harness/adapters/ext_web/q1k3_runner/q1k3_runner.mjs (read-only)',
    reference_runner_sha256: refRunnerHash,
    rng_seed: RNG_SEED,
    tick_rate_hz: TICK_RATE_HZ,
    horizon_frames: HORIZON_FRAMES,
    pixel_checkpoint_interval: PIXEL_CHECKPOINT_INTERVAL,
    puppeteer_resolved: pupPath,
    emitted_files: [],
    probes: {},
  };

  try {
    // 1. Open-loop scripted strafe + jump + shotgun burst (1,200 frames)
    const strafeTape = makeScriptedStrafeShootTape(HORIZON_FRAMES);
    const strafeVer = await doubleRunVerifyTape(
      'scripted_strafe_shoot_1200',
      puppeteer,
      url,
      strafeTape,
      RNG_SEED,
      PIXEL_CHECKPOINT_INTERVAL
    );
    summary.probes.scripted_strafe_shoot_1200 = summarizeProbe(strafeVer);

    // 2. Reactive combat + aiming + stuck-avoidance probe (1,200 frames)
    // First pass generates the exact action tape from live state observations.
    const reactiveGen = await runOnce(puppeteer, url, {
      mode: 'reactive',
      tape: [],
      horizon: HORIZON_FRAMES,
      seed: RNG_SEED,
      pixelInterval: PIXEL_CHECKPOINT_INTERVAL,
    });
    const reactiveTape = reactiveGen.recordedActions;
    // Now replay that exact recorded tape twice on two fresh Chromium launches!
    const reactiveVer = await doubleRunVerifyTape(
      'reactive_combat_1200',
      puppeteer,
      url,
      reactiveTape,
      RNG_SEED,
      PIXEL_CHECKPOINT_INTERVAL
    );
    summary.probes.reactive_combat_1200 = summarizeProbe(reactiveVer);

    // Emit replay JSONs ONLY when simulation double-run SHA-256 matches and zero page errors
    fs.mkdirSync(RUNS_DIR, { recursive: true });

    if (strafeVer.sim_verified_double_run && strafeVer.run1.page_errors.length === 0) {
      const outPath = path.join(RUNS_DIR, 'ext_q1k3_deep_scripted_strafe_shoot_1200.json');
      const replay = buildReplayJson({
        agentId: 'ext-q1k3-deep-scripted-strafe-shoot-1200',
        commitSha,
        refRunnerHash,
        actionEncoding: 'bitmask (1=W, 2=A, 4=S, 8=D, 16=Space, 32=Fire)',
        actions: strafeTape,
        verification: strafeVer,
        notes: 'Open-loop 1200-frame (20s @ 60 Hz) forward+strafe+jump+shotgun combat probe on unmodified phoboslab/q1k3 m1.',
      });
      fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + '\n');
      summary.emitted_files.push(path.relative(REPO_ROOT, outPath));
    }

    if (reactiveVer.sim_verified_double_run && reactiveVer.run1.page_errors.length === 0) {
      const outPath = path.join(RUNS_DIR, 'ext_q1k3_deep_reactive_combat_1200.json');
      const replay = buildReplayJson({
        agentId: 'ext-q1k3-deep-reactive-combat-1200',
        commitSha,
        refRunnerHash,
        actionEncoding: '[bitmask, mouse_dx] (bitmask: 1=W, 2=A, 4=S, 8=D, 16=Space, 32=Fire; mouse_dx: int movementX)',
        actions: reactiveTape,
        verification: reactiveVer,
        notes: 'Reactive 1200-frame (20s @ 60 Hz) FPS combat + yaw aiming + stuck-avoidance probe on unmodified phoboslab/q1k3 m1, recorded and replayed twice for bit-for-bit double-run verification.',
      });
      fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + '\n');
      summary.emitted_files.push(path.relative(REPO_ROOT, outPath));
    }
  } finally {
    server.close();
  }

  const summaryPath = path.join(__dirname, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));

  const allOk =
    summary.probes.scripted_strafe_shoot_1200?.sim_verified_double_run &&
    summary.probes.reactive_combat_1200?.sim_verified_double_run;
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
