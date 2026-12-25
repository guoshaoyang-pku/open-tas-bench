'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const DEFAULT_REPO_PATH = '/tmp/open-tas-ext-batch3/underrun';
const PINNED_SHA = 'f933e29152d7fc1ca61d4b3eaa8b29551d7d7a62';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;

const SOURCE_FILES = [
  'source/game.js',
  'source/random.js',
  'source/renderer.js',
  'source/entity.js',
  'source/entity-cpu.js',
  'source/entity-player.js',
  'source/entity-plasma.js',
  'source/entity-spider.js',
  'source/entity-sentry.js',
  'source/entity-particle.js',
  'source/entity-health.js',
  'source/entity-explosion.js',
  'source/terminal.js',
];

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure Node.js PNG decoder supporting non-interlaced indexed (color_type=3, 1/2/4/8-bit),
 * RGB (color_type=2, 8-bit), and RGBA (color_type=6, 8-bit) PNGs.
 */
function decodePngToRgba(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    throw new Error(`Not a valid PNG: ${filePath}`);
  }
  let offset = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset); offset += 4;
    const type = buf.subarray(offset, offset + 4).toString('ascii'); offset += 4;
    const data = buf.subarray(offset, offset + len); offset += len;
    offset += 4; // CRC

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
      if (interlace !== 0) throw new Error(`Interlaced PNG unsupported: ${filePath}`);
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  let bpp, rowBytes;
  if (colorType === 3) {
    bpp = 1;
    rowBytes = Math.ceil((width * bitDepth) / 8);
  } else if (colorType === 2) {
    if (bitDepth !== 8) throw new Error(`Unsupported RGB bitDepth ${bitDepth}`);
    bpp = 3;
    rowBytes = width * 3;
  } else if (colorType === 6) {
    if (bitDepth !== 8) throw new Error(`Unsupported RGBA bitDepth ${bitDepth}`);
    bpp = 4;
    rowBytes = width * 4;
  } else {
    throw new Error(`Unsupported PNG colorType ${colorType}`);
  }

  const pixels = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)];
    const srcStart = y * (rowBytes + 1) + 1;
    const dstStart = y * rowBytes;
    const prevStart = (y - 1) * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const val = raw[srcStart + x];
      const a = x >= bpp ? pixels[dstStart + x - bpp] : 0;
      const b = y > 0 ? pixels[prevStart + x] : 0;
      const c = (x >= bpp && y > 0) ? pixels[prevStart + x - bpp] : 0;
      let recon;
      switch (filter) {
        case 0: recon = val; break;
        case 1: recon = (val + a) & 0xff; break;
        case 2: recon = (val + b) & 0xff; break;
        case 3: recon = (val + ((a + b) >> 1)) & 0xff; break;
        case 4: recon = (val + paeth(a, b, c)) & 0xff; break;
        default: throw new Error(`Invalid PNG filter ${filter}`);
      }
      pixels[dstStart + x] = recon;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (colorType === 3) {
    if (!palette) throw new Error(`Indexed PNG missing PLTE: ${filePath}`);
    const mask = (1 << bitDepth) - 1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bitPos = x * bitDepth;
        const byteVal = pixels[y * rowBytes + (bitPos >> 3)];
        const shift = 8 - bitDepth - (bitPos & 7);
        const idx = (byteVal >> shift) & mask;
        const out = (y * width + x) * 4;
        rgba[out] = palette[idx * 3];
        rgba[out + 1] = palette[idx * 3 + 1];
        rgba[out + 2] = palette[idx * 3 + 2];
        rgba[out + 3] = (trns && idx < trns.length) ? trns[idx] : 255;
      }
    }
  } else if (colorType === 2) {
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = pixels[i * 3];
      rgba[i * 4 + 1] = pixels[i * 3 + 1];
      rgba[i * 4 + 2] = pixels[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else {
    rgba.set(pixels);
  }
  return { width, height, data: rgba };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWebGLStub() {
  const noop = () => {};
  const gl = {
    DEPTH_TEST: 0x0b71,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ARRAY_BUFFER: 0x8892,
    DYNAMIC_DRAW: 0x88e8,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_MIN_FILTER: 0x2801,
    NEAREST: 0x2600,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    CLAMP_TO_EDGE: 0x812f,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    TRIANGLES: 0x0004,
    FLOAT: 0x1406,
    createBuffer: () => ({}),
    bindBuffer: noop,
    bufferData: noop,
    createProgram: () => ({}),
    createShader: () => ({}),
    shaderSource: noop,
    compileShader: noop,
    attachShader: noop,
    linkProgram: noop,
    useProgram: noop,
    getUniformLocation: () => ({}),
    getAttribLocation: () => 0,
    enableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    enable: noop,
    blendFunc: noop,
    viewport: noop,
    createTexture: () => ({}),
    bindTexture: noop,
    texImage2D: noop,
    texParameteri: noop,
    uniform3f: noop,
    uniform1fv: noop,
    clearColor: noop,
    clear: noop,
    drawArrays: noop,
  };
  return gl;
}

function verifyRepoCommit(repoPath, expectedSha = PINNED_SHA) {
  const actual = execFileSync('git', ['-C', repoPath, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (actual !== expectedSha) {
    throw new Error(`Commit SHA mismatch at ${repoPath}: expected ${expectedSha}, got ${actual}`);
  }
  return actual;
}

function createUnderrunEnv({ repoPath = DEFAULT_REPO_PATH, seed = 42, levelId = 1 } = {}) {
  const commitSha = verifyRepoCommit(repoPath);

  // Pre-decode level PNGs once per env creation
  const decodedImages = new Map();
  for (const name of ['l1', 'l2', 'l3']) {
    decodedImages.set(`m/${name}.png`, decodePngToRgba(path.join(repoPath, 'm', `${name}.png`)));
  }

  let virtualTimeMs = 0;
  let nextTimerId = 1;
  const timers = new Map(); // id -> { fn, atMs }
  const rng = mulberry32(seed);
  let mathRandomCalls = 0;
  let rafCallbacks = 0;
  let currentDrawnImage = null;

  const glStub = makeWebGLStub();

  const canvas2dStub = {
    drawImage(img) {
      currentDrawnImage = img;
    },
    getImageData(sx, sy, sw, sh) {
      const src = currentDrawnImage && decodedImages.get(currentDrawnImage.src);
      if (!src) {
        return { width: sw, height: sh, data: new Uint8ClampedArray(sw * sh * 4) };
      }
      return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
    },
  };

  const mainCanvas = {
    width: 320,
    height: 180,
    clientWidth: 320,
    clientHeight: 180,
    style: { opacity: 1 },
    getContext(kind) {
      if (kind === 'webgl' || kind === 'experimental-webgl') return glStub;
      if (kind === '2d') return canvas2dStub;
      return null;
    },
  };

  const terminalEl = {
    innerHTML: '',
    style: { opacity: 0, display: 'none' },
  };

  const documentStub = {
    onclick: null,
    onkeydown: null,
    onkeyup: null,
    onmousemove: null,
    onmousedown: null,
    onmouseup: null,
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 64,
          height: 64,
          getContext(kind) {
            if (kind === '2d') return canvas2dStub;
            return null;
          },
        };
      }
      return { style: {}, innerHTML: '' };
    },
  };

  class ImageStub {
    constructor() {
      this._src = '';
      this._onload = null;
    }
    set src(val) {
      this._src = val;
      if (typeof this._onload === 'function') {
        this._onload.call(this);
      }
    }
    get src() {
      return this._src;
    }
    set onload(fn) {
      this._onload = fn;
      if (this._src && typeof fn === 'function') {
        fn.call(this);
      }
    }
    get onload() {
      return this._onload;
    }
  }

  // Build deterministic Math wrapper BEFORE loading game.js (which does `_math = Math`)
  const seededMath = Object.create(Math);
  seededMath.random = function () {
    mathRandomCalls++;
    return rng();
  };

  const sandbox = {
    Math: seededMath,
    Uint8Array,
    Uint8ClampedArray,
    Float32Array,
    Array,
    Object,
    String,
    Number,
    Boolean,
    console,
    document: documentStub,
    c: mainCanvas,
    a: terminalEl,
    Image: ImageStub,
    performance: {
      now: () => virtualTimeMs,
    },
    requestAnimationFrame: () => {
      rafCallbacks++;
      return rafCallbacks;
    },
    setTimeout(fn, delayMs) {
      const id = nextTimerId++;
      timers.set(id, { fn, atMs: virtualTimeMs + (Number(delayMs) || 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    // Audio stubs (sonantx/WebAudio excluded)
    audio_sfx_shoot: 0,
    audio_sfx_hurt: 1,
    audio_sfx_beep: 2,
    audio_sfx_explode: 3,
    audio_sfx_terminal: 4,
    audio_sfx_hit: 5,
    audio_sfx_pickup: 6,
    audio_init(cb) { if (cb) cb(); },
    audio_play() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);

  for (const rel of SOURCE_FILES) {
    const code = fs.readFileSync(path.join(repoPath, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }

  // Initialize renderer (uses real source/renderer.js against WebGL stub)
  vm.runInContext('renderer_init();', ctx);

  // Load requested level directly (bypassing intro terminal screen)
  vm.runInContext(`current_level = ${levelId - 1}; next_level();`, ctx);

  let frame = 0;

  function fireDueTimers() {
    // Run due timers deterministically ordered by (atMs, id)
    for (let guard = 0; guard < 128; guard++) {
      let bestId = null;
      let best = null;
      for (const [id, t] of timers.entries()) {
        if (t.atMs <= virtualTimeMs + 1e-9) {
          if (!best || t.atMs < best.atMs || (t.atMs === best.atMs && id < bestId)) {
            bestId = id;
            best = t;
          }
        }
      }
      if (bestId === null) break;
      timers.delete(bestId);
      best.fn();
    }
  }

  /**
   * Apply a compact action encoding for the current frame.
   * Format: string of chars ('U','D','L','R','F','N'), optionally followed by '@mx,my'
   * e.g. "RF@180,90" or "UL" or "N".
   */
  function applyAction(action) {
    let keysPart = action || 'N';
    let mx = null, my = null;
    if (typeof action === 'string' && action.includes('@')) {
      const [kp, mp] = action.split('@');
      keysPart = kp;
      const [xs, ys] = mp.split(',');
      mx = Number(xs);
      my = Number(ys);
    }
    const left = keysPart.includes('L') ? 1 : 0;
    const right = keysPart.includes('R') ? 1 : 0;
    const up = keysPart.includes('U') ? 1 : 0;
    const down = keysPart.includes('D') ? 1 : 0;
    const shoot = keysPart.includes('F') ? 1 : 0;

    vm.runInContext(
      `keys[37]=${left}; keys[38]=${up}; keys[39]=${right}; keys[40]=${down}; keys[512]=${shoot};` +
      (mx !== null && Number.isFinite(mx) ? ` mouse_x=${mx};` : '') +
      (my !== null && Number.isFinite(my) ? ` mouse_y=${my};` : ''),
      ctx
    );
  }

  function step(action = 'N') {
    virtualTimeMs = (frame + 1) * DT_MS;
    applyAction(action);
    fireDueTimers();
    vm.runInContext('game_tick();', ctx);
    frame++;
  }

  function getState() {
    return vm.runInContext(`({
      current_level,
      cpus_total,
      cpus_rebooted,
      num_verts,
      level_num_verts,
      num_lights,
      rand_high,
      rand_low,
      camera_x,
      camera_y,
      camera_z,
      camera_shake,
      entity_count: entities.length,
      player: entity_player ? {
        x: entity_player.x,
        y: entity_player.y,
        z: entity_player.z,
        vx: entity_player.vx,
        vy: entity_player.vy,
        vz: entity_player.vz,
        h: entity_player.h,
        s: entity_player.s,
        dead: !!entity_player._dead,
      } : null,
      spiders_alive: entities.filter(e => e instanceof entity_spider_t && !e._dead).length,
      sentries_alive: entities.filter(e => e instanceof entity_sentry_t && !e._dead).length,
      cpus: entities.filter(e => e instanceof entity_cpu_t).map(e => ({ x: e.x, z: e.z, h: e.h })),
      player_plasma: entities.filter(e => e instanceof entity_plasma_t && !e._dead).length,
      sentry_plasma: entities.filter(e => e instanceof entity_sentry_plasma_t && !e._dead).length,
    })`, ctx);
  }

  function getLevelGrid() {
    return vm.runInContext('({ w: level_width, h: level_height, data: Array.from(level_data) })', ctx);
  }

  function getEnemies() {
    return vm.runInContext(`entities
      .filter(e => !e._dead && (e instanceof entity_spider_t || e instanceof entity_sentry_t))
      .map(e => ({ type: e instanceof entity_spider_t ? 'spider' : 'sentry', x: e.x, z: e.z, h: e.h }))`, ctx);
  }

  function getCanonicalHash() {
    const s = getState();
    const round = (v) => Math.round(v * 1e6) / 1e6;
    const payload = {
      frame,
      level: s.current_level,
      cpus_total: s.cpus_total,
      cpus_rebooted: s.cpus_rebooted,
      rand_high: s.rand_high,
      rand_low: s.rand_low,
      math_random_calls: mathRandomCalls,
      entity_count: s.entity_count,
      spiders_alive: s.spiders_alive,
      sentries_alive: s.sentries_alive,
      player: s.player ? {
        x: round(s.player.x),
        y: round(s.player.y),
        z: round(s.player.z),
        vx: round(s.player.vx),
        vy: round(s.player.vy),
        vz: round(s.player.vz),
        h: s.player.h,
        s: s.player.s,
        dead: s.player.dead,
      } : null,
      camera: {
        x: round(s.camera_x),
        y: round(s.camera_y),
        z: round(s.camera_z),
        shake: round(s.camera_shake),
      },
      cpus: s.cpus.map((c) => ({ x: c.x, z: c.z, h: c.h })),
    };
    const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return `sha256:${digest}`;
  }

  return {
    commitSha,
    seed,
    levelId,
    tickRateHz: TICK_RATE_HZ,
    step,
    getState,
    getLevelGrid,
    getEnemies,
    getCanonicalHash,
    getMathRandomCalls: () => mathRandomCalls,
    getFrame: () => frame,
  };
}

module.exports = {
  DEFAULT_REPO_PATH,
  PINNED_SHA,
  TICK_RATE_HZ,
  decodePngToRgba,
  verifyRepoCommit,
  createUnderrunEnv,
};
