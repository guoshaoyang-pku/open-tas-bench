'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch5/SpaceInvaders';
const COMMIT_SHA = '6de3f7cfe5ec0cc07e8a437bd80af7b6246c3c1d';
const GAME_ID = 'ext_space_invaders';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const BASE_EPOCH_MS = 1700000000000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function resolvePuppeteer() {
  try {
    return require('puppeteer');
  } catch (_) {
    const candidates = [
      '/Users/guoshaoyang/.npm/_npx/4b4c857f6efdfb61/node_modules/puppeteer',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        return require(c);
      }
    }
    throw new Error('Could not resolve puppeteer module');
  }
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const rawUrl = (req.url || '/').split('?')[0];
      const rel = rawUrl === '/' ? '/index.html' : rawUrl;
      const safePath = path.normalize(path.join(rootDir, rel));
      if (!safePath.startsWith(path.resolve(rootDir))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(safePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(safePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        if (rel.endsWith('/module/Aliens.js')) {
          // Guard upstream null dereference when >5 aliens explode simultaneously within kaboom animation duration.
          const src = data.toString('utf8').replace(
            /_explosion\.reset\(alien\.body\.x,alien\.body\.y\);\s*_explosion\.play\('kaboom',30,false,true\);/,
            "if(_explosion){_explosion.reset(alien.body.x,alien.body.y);_explosion.play('kaboom',30,false,true);}"
          );
          res.end(src);
          return;
        }
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const url = ['http:', '', `127.0.0.1:${addr.port}`, 'index.html'].join('/');
      resolve({ server, url });
    });
  });
}

function installVirtualEnv(seed, baseEpochMs, dtMs) {
  // Seeded Mulberry32 PRNG replacing Math.random before any upstream script runs.
  let s = seed >>> 0;
  function mulberry32() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  Math.random = mulberry32;
  window.__tasSeed = seed;
  window.__tasSetVt = (ms) => { virtualTimeMs = ms; };
  window.__tasRng = mulberry32;

  // Virtual clock: Date.now(), new Date(), performance.now()
  let virtualTimeMs = 0;
  let tickCount = 0;
  const RealDate = Date;
  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) {
      return new RealDate(baseEpochMs + virtualTimeMs).toString();
    }
    if (args.length === 0) {
      return new RealDate(baseEpochMs + virtualTimeMs);
    }
    return new RealDate(...args);
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = () => baseEpochMs + Math.round(virtualTimeMs);
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;

  if (window.performance) {
    Object.defineProperty(window.performance, 'now', {
      configurable: true,
      writable: true,
      value: () => virtualTimeMs,
    });
  }

  // Virtual requestAnimationFrame queue
  let nextRafId = 1;
  let rafQueue = new Map();
  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };
  window.webkitRequestAnimationFrame = window.requestAnimationFrame;
  window.webkitCancelAnimationFrame = window.cancelAnimationFrame;
  window.mozRequestAnimationFrame = window.requestAnimationFrame;
  window.mozCancelAnimationFrame = window.cancelAnimationFrame;

  // Keyboard state tracking + synthetic KeyboardEvent dispatch
  const keyState = { left: false, right: false, space: false };
  const KEY_DEFS = {
    left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
    right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    space: { key: ' ', code: 'Space', keyCode: 32 },
  };
  function dispatchKey(type, def) {
    const ev = new KeyboardEvent(type, {
      key: def.key,
      code: def.code,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(ev, 'keyCode', { get: () => def.keyCode });
    Object.defineProperty(ev, 'which', { get: () => def.keyCode });
    window.dispatchEvent(ev);
  }
  window.__tasSetKeys = (next) => {
    for (const k of ['left', 'right', 'space']) {
      const want = Boolean(next[k]);
      if (want !== keyState[k]) {
        keyState[k] = want;
        dispatchKey(want ? 'keydown' : 'keyup', KEY_DEFS[k]);
      }
    }
  };

  window.__tasSeedPhaserRng = () => {
    const game = window.Phaser && window.Phaser.GAMES && window.Phaser.GAMES[0];
    if (game && game.rnd && typeof game.rnd.sow === 'function') {
      game.rnd.sow([seed, seed ^ 0x9e3779b9, seed + 17]);
    }
  };

  window.__tasGetState = () => {
    const game = window.Phaser && window.Phaser.GAMES && window.Phaser.GAMES[0];
    if (!game || !game.state || !game.world) {
      return { ready: false, state: 'none', tick: tickCount, virtual_time_ms: virtualTimeMs, raf_q: rafQueue.size };
    }
    const stateName = game.state.current || 'none';
    let score = 0;
    let health = 100;
    let lives = 3;
    let playerX = null;
    let playerY = null;
    let playerAlive = false;
    let aliensAlive = 0;
    let aliensTotal = 0;
    let playerBulletsAlive = 0;
    let enemyBulletsAlive = 0;
    const alienXs = [];
    const enemyBullets = [];

    if (game.world.children) {
      for (const child of game.world.children) {
        if (!child) continue;
        if (typeof child.text === 'string') {
          let m;
          if ((m = child.text.match(/^Score:\s*(-?\d+)/))) score = Number(m[1]);
          else if ((m = child.text.match(/^Health:\s*(-?\d+)/))) health = Number(m[1]);
          else if ((m = child.text.match(/^Lives:\s*(-?\d+)/))) lives = Number(m[1]);
        } else if (child.key === 'ship') {
          playerX = Math.round(child.x * 1000) / 1000;
          playerY = Math.round(child.y * 1000) / 1000;
          playerAlive = Boolean(child.alive);
        } else if (child.children && Array.isArray(child.children) && child.children.length > 0) {
          const firstKey = child.children[0] && child.children[0].key;
          if (firstKey === 'invader') {
            aliensTotal = child.children.length;
            const gx = child.x || 0;
            const gy = child.y || 0;
            for (const a of child.children) {
              if (a && a.alive) {
                aliensAlive++;
                alienXs.push({
                  x: Math.round((gx + a.x) * 1000) / 1000,
                  y: Math.round((gy + a.y) * 1000) / 1000,
                });
              }
            }
          } else if (firstKey === 'bullet') {
            for (const b of child.children) {
              if (b && b.exists) playerBulletsAlive++;
            }
          } else if (firstKey === 'enemyBullet') {
            for (const b of child.children) {
              if (b && b.exists) {
                enemyBulletsAlive++;
                enemyBullets.push({
                  x: Math.round(b.x * 1000) / 1000,
                  y: Math.round(b.y * 1000) / 1000,
                });
              }
            }
          }
        }
      }
    }

    return {
      ready: true,
      state: stateName,
      tick: tickCount,
      virtual_time_ms: Math.round(virtualTimeMs * 1000) / 1000,
      raf_q: rafQueue.size,
      score,
      health,
      lives,
      player_x: playerX,
      player_y: playerY,
      player_alive: playerAlive,
      aliens_alive: aliensAlive,
      aliens_total: aliensTotal,
      player_bullets_alive: playerBulletsAlive,
      enemy_bullets_alive: enemyBulletsAlive,
      alien_positions: alienXs,
      enemy_bullets: enemyBullets,
    };
  };

  window.__tasFlushRaf = (steps = 1, advanceClock = true) => {
    for (let i = 0; i < steps; i++) {
      if (advanceClock) {
        tickCount++;
        virtualTimeMs = tickCount * dtMs;
      }
      const cbs = Array.from(rafQueue.values());
      rafQueue.clear();
      for (const cb of cbs) {
        cb(virtualTimeMs);
      }
    }
    return window.__tasGetState();
  };
}

function parseAction(token) {
  const t = String(token || 'N');
  return {
    left: t.includes('L'),
    right: t.includes('R'),
    space: t.includes('S'),
  };
}

function hashStateStream(stream) {
  return crypto.createHash('sha256').update(JSON.stringify(stream)).digest('hex');
}

async function runSession({
  upstreamDir = DEFAULT_UPSTREAM_DIR,
  seed = 42,
  actions = null,
  policy = null,
  maxTicks = 1200,
  sampleInterval = 1,
  returnTrace = false,
}) {
  const puppeteer = resolvePuppeteer();
  const { server, url } = await startStaticServer(upstreamDir);
  let browser = null;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu-sandbox',
        '--mute-audio',
      ],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 800, height: 600, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(installVirtualEnv, seed, BASE_EPOCH_MS, DT_MS);
    await page.goto(url, { waitUntil: 'load', timeout: 15000 });

    // Wait for Phaser game to instantiate and reach 'Start' state WITHOUT advancing virtual clock.
    const bootT0 = Date.now();
    let bootState = null;
    for (let i = 0; i < 1200; i++) {
      bootState = await page.evaluate(() => {
        if (window.Phaser && window.Phaser.GAMES && window.Phaser.GAMES[0]) {
          window.__tasSeedPhaserRng();
        }
        return window.__tasFlushRaf(1, false);
      });
      if (bootState.state === 'Start' && bootState.raf_q >= 1) break;
      await new Promise((res) => setTimeout(res, 5));
      if (Date.now() - bootT0 > 15000) break;
    }
    if (!bootState || bootState.state !== 'Start') {
      throw new Error(`Game did not reach Start state (got ${bootState && bootState.state})`);
    }

    // Stop Phaser's internal rAF/setTimeout loop and drive game.update() directly at exact fixed ticks.
    await page.evaluate((baseEpoch, dt) => {
      const g = window.Phaser && window.Phaser.GAMES && window.Phaser.GAMES[0];
      if (g && g.raf && typeof g.raf.stop === 'function') {
        g.raf.stop();
      }
      if (g && g.time) {
        g.time.time = baseEpoch;
        g.time.now = baseEpoch;
        g.time.prevTime = baseEpoch;
        g.time.elapsed = dt;
        g.time.physicsElapsed = dt / 1000;
        g.time.frames = 0;
        g.time._started = baseEpoch;
        if (g.time.events) {
          g.time.events.removeAll();
        }
        if (!g.time.__tasPatched) {
          const origUpdate = g.time.update.bind(g.time);
          g.time.__tasPatched = true;
          g.time.update = function (time) {
            origUpdate(time);
            this.elapsed = dt;
            this.physicsElapsed = dt / 1000;
          };
        }
      }
      window.__tasSeedPhaserRng();
      window.__tasManualGame = g;
      window.__tasBaseEpoch = baseEpoch;
      window.__tasDtMs = dt;
      window.__tasTick = 0;
      window.__tasSetVt(0);
      window.__tasFlushRaf = (steps = 1, advanceClock = true) => {
        for (let i = 0; i < steps; i++) {
          if (advanceClock) {
            window.__tasTick++;
          }
          const vt = window.__tasTick * window.__tasDtMs;
          window.__tasSetVt(vt);
          const t = window.__tasBaseEpoch + Math.round(vt);
          if (window.__tasManualGame) {
            window.__tasManualGame.update(t);
          }
        }
        return window.__tasGetState();
      };
    }, BASE_EPOCH_MS, DT_MS);

    const recordedActions = [];
    const stateTrace = [];
    let finalState = bootState;
    let lastPlayState = null;
    let endReason = 'max_ticks';
    const t0 = Date.now();

    const totalTicks = actions ? actions.length : maxTicks;
    for (let t = 0; t < totalTicks; t++) {
      let token;
      if (actions) {
        token = actions[t];
      } else {
        token = policy ? policy(finalState, t) : 'N';
      }
      recordedActions.push(token);

      const keys = parseAction(token);
      finalState = await page.evaluate(
        (k) => {
          window.__tasSetKeys(k);
          return window.__tasFlushRaf(1, true);
        },
        keys
      );

      if (finalState.state === 'Play') {
        lastPlayState = finalState;
      }

      if (t % sampleInterval === 0 || t === totalTicks - 1 || finalState.state === 'End') {
        stateTrace.push({
          t,
          state: finalState.state,
          score: finalState.score,
          health: finalState.health,
          lives: finalState.lives,
          px: finalState.player_x,
          aa: finalState.aliens_alive,
          pb: finalState.player_bullets_alive,
          eb: finalState.enemy_bullets_alive,
        });
      }

      if (finalState.state === 'End') {
        endReason = lastPlayState && lastPlayState.aliens_alive === 0 ? 'victory' : 'game_over';
        if (lastPlayState) {
          finalState = {
            ...finalState,
            score: lastPlayState.score,
            health: endReason === 'victory' ? lastPlayState.health : 0,
            lives: endReason === 'victory' ? lastPlayState.lives : 0,
            aliens_alive: lastPlayState.aliens_alive,
            aliens_total: lastPlayState.aliens_total,
            player_x: lastPlayState.player_x,
            player_y: lastPlayState.player_y,
          };
        }
        break;
      }
    }

    const elapsedSec = (Date.now() - t0) / 1000;
    const hash = hashStateStream({
      seed,
      tick_rate_hz: TICK_RATE_HZ,
      frames: recordedActions.length,
      trace: stateTrace,
    });

    return {
      finalState,
      endReason,
      actions: recordedActions,
      frames_or_moves: recordedActions.length,
      hash,
      elapsedSec,
      traceLen: stateTrace.length,
      trace: returnTrace ? stateTrace : undefined,
    };
  } finally {
    if (browser) await browser.close();
    await new Promise((res) => server.close(res));
  }
}

module.exports = {
  COMMIT_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  DEFAULT_UPSTREAM_DIR,
  runSession,
};
