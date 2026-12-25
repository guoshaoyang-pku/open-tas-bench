'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const zlib = require('zlib');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch6/javascript-gauntlet';
const PINNED_SHA = '2f9020dc642ba3bf98fd20a5251bed5c9d84d924';
const TICK_RATE_HZ = 60;
const EPOCH_MS = 1700000000000;
const DEFAULT_LEVEL_INDEX = 8; // Dungeon One (levels/level1.png)
const DEFAULT_PLAYER_CLASS = 'WARRIOR';

// Deterministic 32-bit LCG (Numerical Recipes parameters)
function makeLcg(seed) {
  let state = (seed >>> 0) || 1;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Pure-JS lossless PNG decoder for 8-bit RGB (ct=2) and RGBA (ct=6) images.
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) throw new Error(`Invalid PNG signature: ${filePath}`);
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.slice(offset + 4, offset + 8).toString('ascii');
    const data = buf.slice(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format (bd=${bitDepth}, ct=${colorType}): ${filePath}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcStart = y * (stride + 1) + 1;
    const dstStart = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[srcStart + i];
      const a = i >= bpp ? pixels[dstStart + i - bpp] : 0;
      const b = y > 0 ? pixels[dstStart - stride + i] : 0;
      const c = y > 0 && i >= bpp ? pixels[dstStart - stride + i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      pixels[dstStart + i] = val;
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0, q = 0; i < width * height; i++, p += bpp, q += 4) {
    rgba[q] = pixels[p];
    rgba[q + 1] = pixels[p + 1];
    rgba[q + 2] = pixels[p + 2];
    rgba[q + 3] = bpp === 4 ? pixels[p + 3] : 255;
  }
  return { width, height, data: rgba };
}

function makeStubElement(tagOrId) {
  const el = {
    id: String(tagOrId || ''),
    tagName: String(tagOrId || 'div').toUpperCase(),
    className: '',
    innerHTML: '',
    textContent: '',
    width: 768,
    height: 768,
    style: { display: '', visibility: '', opacity: '1' },
    hide() { this.style.display = 'none'; return this; },
    show() { this.style.display = ''; return this; },
    showIf(cond) { this.style.display = cond ? '' : 'none'; return this; },
    update(val) { this.innerHTML = String(val); return this; },
    setClassName(cn) { this.className = cn; return this; },
    toggleClassName() { return this; },
    removeAttribute() { return this; },
    fade(v) { this.style.opacity = String(v); return this; },
    on() { return this; },
    down() { return makeStubElement('child'); },
    select() { return [makeStubElement('k0'), makeStubElement('k1'), makeStubElement('k2'), makeStubElement('k3')]; },
    addEventListener() {},
    removeEventListener() {},
    appendChild(c) { return c; },
    getContext() { return makeStubCtx(); },
  };
  return el;
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    drawImage() {},
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };
}

function loadUpstreamCode(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  return {
    stateMachine: fs.readFileSync(path.join(upstreamDir, 'js/game/vendor/state-machine.js'), 'utf8'),
    base: fs.readFileSync(path.join(upstreamDir, 'js/game/base.js'), 'utf8'),
    pubsub: fs.readFileSync(path.join(upstreamDir, 'js/game/pubsub.js'), 'utf8'),
    key: fs.readFileSync(path.join(upstreamDir, 'js/game/key.js'), 'utf8'),
    math: fs.readFileSync(path.join(upstreamDir, 'js/game/math.js'), 'utf8'),
    gauntlet: fs.readFileSync(path.join(upstreamDir, 'js/gauntlet.js'), 'utf8'),
  };
}

function createGauntletEnv({
  seed = 42,
  levelIndex = DEFAULT_LEVEL_INDEX,
  playerClass = DEFAULT_PLAYER_CLASS,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const code = loadUpstreamCode(upstreamDir);
  const dtMs = 1000 / tickRateHz;
  let nowMs = EPOCH_MS;

  // Virtual timer & rAF queues (zero wall-clock dependency)
  let nextTimerId = 1;
  const timers = new Map();
  function virtualSetTimeout(fn, delayMs) {
    const id = nextTimerId++;
    timers.set(id, { id, dueMs: nowMs + Math.max(0, Number(delayMs) || 0), fn });
    return id;
  }
  function virtualClearTimeout(id) {
    timers.delete(id);
  }
  let nextRafId = 1;
  const rafQueue = new Map();
  function virtualRaf(fn) {
    const id = nextRafId++;
    rafQueue.set(id, fn);
    return id;
  }
  function virtualCancelRaf(id) {
    rafQueue.delete(id);
  }
  function flushTimers() {
    let safety = 0;
    while (safety++ < 64) {
      let earliest = null;
      for (const entry of timers.values()) {
        if (entry.dueMs <= nowMs) {
          if (!earliest || entry.dueMs < earliest.dueMs || (entry.dueMs === earliest.dueMs && entry.id < earliest.id)) {
            earliest = entry;
          }
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      if (typeof earliest.fn === 'function') earliest.fn();
    }
  }

  // Minimal DOM stubs
  const elements = new Map();
  function $(idOrOpts) {
    if (typeof idOrOpts === 'string') {
      if (!elements.has(idOrOpts)) elements.set(idOrOpts, makeStubElement(idOrOpts));
      return elements.get(idOrOpts);
    }
    return makeStubElement((idOrOpts && idOrOpts.tag) || 'div');
  }
  function HTMLElement() {}
  function Event() {}

  const documentStub = {
    body: makeStubElement('body'),
    getElementById: $,
    createElement: makeStubElement,
    addEventListener() {},
    removeEventListener() {},
  };
  const windowStub = {
    document: documentStub,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
  };
  const navigatorStub = { userAgent: 'Mozilla/5.0 (Headless; open-tas-bench)' };

  const seededRandom = makeLcg(seed);
  const vmMath = Object.create(Math);
  vmMath.random = seededRandom;

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(nowMs);
    return new RealDate(...args);
  }
  FakeDate.now = () => nowMs;
  FakeDate.prototype = RealDate.prototype;

  function StubSound() {
    return {
      audio: { ended: true, paused: true },
      play() { return { ended: true }; },
      stop() {},
      fade() {},
    };
  }
  const AudioFXStub = { enabled: false, mute: true };
  function AnimatorStub(opts) {
    this.opts = opts || {};
    this.state = 0;
    this.addSubject = function() { return this; };
    this.play = function() { return this; };
    this.stop = function() { return this; };
  }
  AnimatorStub.tx = { easeOut: (x) => x };
  function CSSStyleSubjectStub() {}

  // Pre-decode level PNGs lazily from upstreamDir without copying any assets
  const levelCache = new Map();
  function decodeLevelUrl(url) {
    const cleanRel = String(url || '').split('?')[0];
    if (!levelCache.has(cleanRel)) {
      const fullPath = path.join(upstreamDir, cleanRel);
      levelCache.set(cleanRel, decodePngRgba(fullPath));
    }
    return levelCache.get(cleanRel);
  }

  const storageObj = {};
  const qsParams = {
    level: String(levelIndex),
    player: String(playerClass).toLowerCase(),
  };

  const GameStub = {
    qsValue(k) { return qsParams[k]; },
    qsBool(k) { return qsParams[k] === 'true' || qsParams[k] === '1'; },
    qsNumber(k) {
      const v = qsParams[k];
      return v !== undefined ? Number(v) : undefined;
    },
    storage() { return storageObj; },
    createCanvas(w, h) {
      const el = makeStubElement('canvas');
      el.width = w || 32;
      el.height = h || 32;
      return el;
    },
    renderToCanvas(w, h, renderFn) {
      const c = GameStub.createCanvas(w, h);
      if (renderFn) renderFn(c.getContext('2d'));
      return c;
    },
    createImage(url, options) {
      const decoded = decodeLevelUrl(url);
      const img = {
        width: decoded.width,
        height: decoded.height,
        _rgba: decoded.data,
        src: url,
      };
      if (options && typeof options.onload === 'function') {
        virtualSetTimeout(options.onload, 0);
      }
      return img;
    },
    parseImage(image, callback) {
      const tw = image.width;
      const th = image.height;
      const data = image._rgba;
      const helpers = {
        valid(tx, ty) { return tx >= 0 && tx < tw && ty >= 0 && ty < th; },
        index(tx, ty) { return (tx + ty * tw) * 4; },
        pixel(tx, ty) {
          if (!helpers.valid(tx, ty)) return null;
          const i = helpers.index(tx, ty);
          return (data[i] << 16) + (data[i + 1] << 8) + data[i + 2];
        },
      };
      for (let ty = 0; ty < th; ty++) {
        for (let tx = 0; tx < tw; tx++) {
          callback(tx, ty, helpers.pixel(tx, ty), helpers);
        }
      }
    },
    loadResources(images, sounds, callback) {
      const imgMap = {};
      for (const im of (images || [])) imgMap[im.id] = { width: 32, height: 32 };
      const sndMap = {};
      for (const sn of (sounds || [])) sndMap[sn.id] = StubSound();
      callback({ images: imgMap, sounds: sndMap });
    },
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    navigator: navigatorStub,
    $: $,
    HTMLElement,
    Event,
    AudioFX: AudioFXStub,
    Animator: AnimatorStub,
    CSSStyleSubject: CSSStyleSubjectStub,
    Game: GameStub,
    Math: vmMath,
    Date: FakeDate,
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: virtualRaf,
    cancelAnimationFrame: virtualCancelRaf,
    confirm: () => true,
    console,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Infinity,
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(code.stateMachine, ctx, { filename: 'state-machine.js' });
  vm.runInContext(code.base, ctx, { filename: 'base.js' });
  vm.runInContext(code.pubsub, ctx, { filename: 'pubsub.js' });
  vm.runInContext(code.key, ctx, { filename: 'key.js' });
  vm.runInContext(code.math, ctx, { filename: 'math.js' });
  vm.runInContext(code.gauntlet, ctx, { filename: 'gauntlet.js' });

  const runnerStub = {
    canvas: { fade() {} },
    start() {},
    setSize() {},
  };

  const game = vm.runInContext('Gauntlet()', ctx);
  game.run(runnerStub);
  flushTimers(); // complete level load onload timer

  // Dismiss initial help overlay immediately so play starts cleanly on tick 1
  if (game.is('help')) {
    game.resume();
  }
  timers.clear();

  let frame = 0;

  function applyAction(token) {
    const t = String(token || 'N').toUpperCase();
    const p = game.player;
    p.moveUp(t.includes('U'));
    p.moveDown(t.includes('D'));
    p.moveLeft(t.includes('L'));
    p.moveRight(t.includes('R'));
    p.fire(t.includes('F'));
    if (t.includes('P')) {
      p.nuke();
    }
  }

  function step(action = 'N') {
    frame += 1;
    nowMs = EPOCH_MS + Math.round(frame * dtMs);
    flushTimers();
    if (game.is('help')) {
      game.resume();
    }
    if (game.is('playing')) {
      applyAction(action);
      game.update(frame);
    }
    return getState();
  }

  function getCounts() {
    let monsters = 0;
    let generators = 0;
    let treasures = 0;
    let doors = 0;
    let weapons = 0;
    const entities = (game.map && game.map.entities) || [];
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (!e.active) continue;
      if (e.monster) monsters++;
      else if (e.generator) generators++;
      else if (e.treasure) treasures++;
      else if (e.door) doors++;
      else if (e.weapon) weapons++;
    }
    return { monsters, generators, treasures, doors, weapons };
  }

  function getState() {
    const p = game.player;
    const counts = getCounts();
    return {
      frame,
      fsm: game.current,
      level: game.map ? game.map.nlevel : levelIndex,
      levelName: game.map && game.map.level ? game.map.level.name : '',
      x: Math.round((p.x || 0) * 100) / 100,
      y: Math.round((p.y || 0) * 100) / 100,
      dir: p.dir,
      health: Math.round((p.health || 0) * 100) / 100,
      score: Math.round(p.score || 0),
      keys: p.keys || 0,
      potions: p.potions || 0,
      dead: Boolean(p.dead),
      won: game.is('won'),
      ...counts,
    };
  }

  function getMapAndEntities() {
    const map = game.map;
    const entities = [];
    if (map && map.entities) {
      for (let i = 0; i < map.entities.length; i++) {
        const e = map.entities[i];
        if (!e.active) continue;
        let kind = 'other';
        if (e.monster) kind = 'monster';
        else if (e.generator) kind = 'generator';
        else if (e.treasure) kind = 'treasure';
        else if (e.door) kind = 'door';
        else if (e.exit) kind = 'exit';
        else if (e.weapon) kind = 'weapon';
        else continue;
        entities.push({
          kind,
          x: Math.round(e.x * 100) / 100,
          y: Math.round(e.y * 100) / 100,
          hp: e.health !== undefined ? e.health : null,
          score: e.type && e.type.score ? e.type.score : 0,
          isKey: Boolean(e.type && e.type.key),
          isPotion: Boolean(e.type && e.type.potion),
          isHealth: Boolean(e.type && e.type.health && e.treasure),
          isPoison: Boolean(e.type && e.type.damage && e.treasure),
          ownerIsPlayer: Boolean(e.owner && e.owner.player),
        });
      }
    }
    return {
      tw: map ? map.tw : 0,
      th: map ? map.th : 0,
      tileSize: 32,
      isWall: (tx, ty) => {
        if (!map || tx < 0 || ty < 0 || tx >= map.tw || ty >= map.th) return true;
        return map.cells[tx + ty * map.tw].wall !== undefined;
      },
      entities,
    };
  }

  function getCanonicalSnapshot() {
    const s = getState();
    const m = getMapAndEntities();
    return {
      ...s,
      entities: m.entities.map((e) => [e.kind, e.x, e.y, e.hp]),
    };
  }

  return {
    game,
    step,
    getState,
    getMapAndEntities,
    getCanonicalSnapshot,
    hashSnapshot() {
      const json = JSON.stringify(getCanonicalSnapshot());
      return 'sha256:' + crypto.createHash('sha256').update(json).digest('hex');
    },
  };
}

module.exports = {
  createGauntletEnv,
  decodePngRgba,
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  DEFAULT_LEVEL_INDEX,
  DEFAULT_PLAYER_CLASS,
};
