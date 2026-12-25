// Headless Puppeteer probe for phoboslab/q1k3 (MIT) using Python-packed build/m and gcc-packed build/l.
// Uses a seeded Math.random() override and verifies asset loading, WebGL rendering, and game tick stepping.
// Does NOT emit fake replay JSON into submissions/runs/.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = process.env.Q1K3_REPO_DIR || '/tmp/open-tas-external-check/q1k3';
const BUILD_DIR = process.env.Q1K3_BUILD_DIR || '/tmp/q1k3-ext-smoke-build';
const RNG_SEED = 0x51314b33; // "Q1K3"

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

// Samples the WebGL framebuffer inside the next rAF callback (right after q1k3 renders,
// before WebGL clears the default drawing buffer because preserveDrawingBuffer is false).
async function samplePixelsInFrame(page) {
  return page.evaluate(() => {
    return new Promise((resolve) => {
      window.__captureNextFrame = () => {
        const canvas = document.querySelector('canvas');
        if (!canvas) {
          resolve({ has_canvas: false });
          return;
        }
        const w = canvas.width;
        const h = canvas.height;
        const glCtx =
          typeof gl !== 'undefined' && gl
            ? gl
            : canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!glCtx) {
          resolve({ has_canvas: true, width: w, height: h, has_gl: false });
          return;
        }

        const glErr = glCtx.getError();
        const buf = new Uint8Array(w * h * 4);
        glCtx.readPixels(0, 0, w, h, glCtx.RGBA, glCtx.UNSIGNED_BYTE, buf);

        let nonBlack = 0;
        let sumR = 0, sumG = 0, sumB = 0;
        const colors = new Set();
        const totalPixels = w * h;
        const step = Math.max(1, Math.floor(totalPixels / 2000));
        for (let p = 0; p < totalPixels; p += step) {
          const i = p * 4;
          const r = buf[i], g = buf[i + 1], b = buf[i + 2];
          sumR += r; sumG += g; sumB += b;
          if (r || g || b) nonBlack++;
          if (colors.size < 64) colors.add((r << 16) | (g << 8) | b);
        }
        const sampled = Math.ceil(totalPixels / step);
        resolve({
          has_canvas: true,
          width: w,
          height: h,
          has_gl: true,
          gl_error: glErr,
          renderer: glCtx.getParameter(glCtx.RENDERER),
          sampled_pixels: sampled,
          non_black_sampled: nonBlack,
          unique_colors_capped_64: colors.size,
          avg_rgb: sampled > 0 ? [
            Math.round((sumR / sampled) * 100) / 100,
            Math.round((sumG / sampled) * 100) / 100,
            Math.round((sumB / sampled) * 100) / 100,
          ] : null,
        });
      };
    });
  });
}

async function main() {
  const result = {
    schema: 'open-tas-bench/q1k3-headless-probe/1.0',
    checked_at: new Date().toISOString(),
    repo_dir: REPO_DIR,
    build_dir: BUILD_DIR,
    rng_seed: RNG_SEED,
    puppeteer_resolved: null,
    http_4xx_5xx: [],
    page_errors: [],
    console_errors: [],
    title_screen: null,
    gameplay: null,
    pass: false,
    notes: [],
  };

  let server;
  let browser;
  try {
    const pupPath = resolvePuppeteerPath();
    result.puppeteer_resolved = pupPath;
    const pupMod = await import(pathToFileURL(pupPath).href);
    const puppeteer = pupMod.default || pupMod;

    const srv = await startStaticServer();
    server = srv.server;

    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 640, height: 360 });

    page.on('pageerror', (err) => {
      result.page_errors.push(String(err.stack || err.message || err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        result.console_errors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        result.http_4xx_5xx.push({ status: res.status(), url: res.url() });
      }
    });

    await page.evaluateOnNewDocument((seed) => {
      let state = seed >>> 0;
      window.__rngCalls = 0;
      Math.random = () => {
        window.__rngCalls++;
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };

      window.__rafCount = 0;
      window.__captureNextFrame = null;
      const origRAF = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => {
        return origRAF((ts) => {
          window.__rafCount++;
          cb(ts);
          if (typeof window.__captureNextFrame === 'function') {
            const fn = window.__captureNextFrame;
            window.__captureNextFrame = null;
            fn();
          }
        });
      };

      if (Element.prototype.requestPointerLock) {
        Element.prototype.requestPointerLock = () => {};
      }
      if (Element.prototype.requestFullscreen) {
        Element.prototype.requestFullscreen = () => Promise.resolve();
      }
    }, RNG_SEED);

    await page.goto(srv.url, { waitUntil: 'networkidle0', timeout: 15000 });

    await page.waitForFunction(
      () =>
        typeof map_data !== 'undefined' &&
        Array.isArray(map_data) &&
        typeof model_data !== 'undefined' &&
        Array.isArray(model_data) &&
        window.__rafCount >= 3,
      { timeout: 10000 }
    );

    const titleState = await page.evaluate(() => ({
      map_count: map_data.length,
      model_count: model_data.length,
      model_byte_sizes: model_data.map((m) => (m && m.length) || 0),
      raf_count: window.__rafCount,
      rng_calls: window.__rngCalls,
      has_g_onclick: typeof g !== 'undefined' && typeof g.onclick === 'function',
    }));
    const titlePixels = await samplePixelsInFrame(page);
    result.title_screen = { state: titleState, pixels: titlePixels };

    const startOutcome = await page.evaluate(() => {
      try {
        if (typeof g !== 'undefined' && typeof g.onclick === 'function') {
          g.onclick();
          return { triggered: true, method: 'g.onclick()', error: null };
        }
        return { triggered: false, method: null, error: 'g.onclick not found' };
      } catch (e) {
        return { triggered: false, method: 'g.onclick()', error: String(e && e.stack || e) };
      }
    });

    const rafBefore = await page.evaluate(() => window.__rafCount);
    await page.waitForFunction(
      (target) => window.__rafCount >= target,
      { timeout: 10000 },
      rafBefore + 15
    ).catch(() => {});

    const gameState = await page.evaluate(() => {
      const p = typeof game_entity_player !== 'undefined' && game_entity_player ? game_entity_player.p : null;
      return {
        map_index: typeof game_map_index !== 'undefined' ? game_map_index : null,
        game_time: typeof game_time !== 'undefined' ? game_time : null,
        game_tick: typeof game_tick !== 'undefined' ? game_tick : null,
        entity_count: typeof game_entities !== 'undefined' && Array.isArray(game_entities) ? game_entities.length : null,
        enemy_count: typeof game_entities_enemies !== 'undefined' && Array.isArray(game_entities_enemies) ? game_entities_enemies.length : null,
        player_pos: p ? [p.x, p.y, p.z] : null,
        player_health: typeof game_entity_player !== 'undefined' && game_entity_player ? game_entity_player._health : null,
        run_frame_is_game_run: typeof run_frame !== 'undefined' && typeof game_run !== 'undefined' && run_frame === game_run,
        raf_count: window.__rafCount,
        rng_calls: window.__rngCalls,
      };
    });

    const posBeforeMove = gameState.player_pos ? [...gameState.player_pos] : null;
    await page.keyboard.down('KeyW');
    await page.waitForFunction(
      (target) => window.__rafCount >= target,
      { timeout: 10000 },
      gameState.raf_count + 10
    ).catch(() => {});
    await page.keyboard.up('KeyW');

    const afterMoveState = await page.evaluate(() => {
      const p = typeof game_entity_player !== 'undefined' && game_entity_player ? game_entity_player.p : null;
      return {
        game_time: typeof game_time !== 'undefined' ? game_time : null,
        game_tick: typeof game_tick !== 'undefined' ? game_tick : null,
        player_pos: p ? [p.x, p.y, p.z] : null,
        raf_count: window.__rafCount,
        rng_calls: window.__rngCalls,
      };
    });

    const gamePixels = await samplePixelsInFrame(page);
    const posDelta =
      posBeforeMove && afterMoveState.player_pos
        ? afterMoveState.player_pos.map((v, i) => Math.round((v - posBeforeMove[i]) * 1000) / 1000)
        : null;

    result.gameplay = {
      start_outcome: startOutcome,
      initial_state: gameState,
      after_key_w_state: afterMoveState,
      player_pos_delta: posDelta,
      pixels: gamePixels,
    };

    const ok =
      result.page_errors.length === 0 &&
      titleState.map_count === 2 &&
      titleState.model_count === 8 &&
      titlePixels.has_gl === true &&
      titlePixels.non_black_sampled > 0 &&
      startOutcome.triggered === true &&
      gameState.run_frame_is_game_run === true &&
      gameState.entity_count > 0 &&
      gameState.player_pos !== null &&
      afterMoveState.game_time > gameState.game_time &&
      gamePixels.non_black_sampled > 0;

    result.pass = ok;
  } catch (err) {
    result.pass = false;
    result.notes.push(String(err.stack || err.message || err));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.close();
  }

  const outPath = path.join(__dirname, 'probe_result.json');
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.pass ? 0 : 1);
}

main();
