'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const DEFAULT_REPO_DIR = '/tmp/open-tas-ext-batch3/javascript-racer';
const PINNED_SHA = '3e8a060b5900755db27f899612a74a77427c853e';
const TICK_RATE_HZ = 60;
const FIXED_DT = 1 / TICK_RATE_HZ;

function makeMulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeAction(action) {
  if (typeof action === 'string') {
    const s = action.toUpperCase();
    return {
      up: s.includes('U'),
      down: s.includes('D'),
      left: s.includes('L'),
      right: s.includes('R'),
    };
  }
  if (action && typeof action === 'object') {
    return {
      up: Boolean(action.up),
      down: Boolean(action.down),
      left: Boolean(action.left),
      right: Boolean(action.right),
    };
  }
  return { up: false, down: false, left: false, right: false };
}

function encodeAction(action) {
  const a = normalizeAction(action);
  let code = '';
  if (a.up) code += 'U';
  if (a.down) code += 'D';
  if (a.left) code += 'L';
  if (a.right) code += 'R';
  return code || 'N';
}

function extractInlineScript(htmlText) {
  const matches = [...htmlText.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
  const inlineBlocks = matches
    .filter((m) => !/\bsrc\s*=/i.test(m[0].slice(0, m[0].indexOf('>'))))
    .map((m) => m[1]);
  if (inlineBlocks.length === 0) {
    throw new Error('Could not find inline game <script> in v4.final.html');
  }
  return inlineBlocks[inlineBlocks.length - 1];
}

function verifyRepoCommit(repoDir) {
  const sha = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  if (sha !== PINNED_SHA) {
    throw new Error(`Expected pinned commit ${PINNED_SHA}, got ${sha} in ${repoDir}`);
  }
  return sha;
}

function createRacerEnv({ repoDir = DEFAULT_REPO_DIR, seed = 42, verifySha = true } = {}) {
  const commitSha = verifySha ? verifyRepoCommit(repoDir) : PINNED_SHA;
  const commonJs = fs.readFileSync(path.join(repoDir, 'common.js'), 'utf8');
  const html = fs.readFileSync(path.join(repoDir, 'v4.final.html'), 'utf8');
  const gameJs = extractInlineScript(html);

  const prng = makeMulberry32(Number(seed) >>> 0);
  let virtualNowMs = 0;

  class MockHTMLElement {
    constructor(tag = 'div', id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = '';
      this.innerHTML = '';
      this.value = '';
      this.selectedIndex = 0;
      this.width = 1024;
      this.height = 768;
      this.style = {};
      this.children = [];
      this.options = [{ value: 'high' }, { value: 'high' }, { value: 'high' }, { value: 'high' }];
      this._attrs = new Map();
      this._listeners = new Map();
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    removeEventListener() {}
    getAttribute(name) {
      return this._attrs.get(name) ?? null;
    }
    setAttribute(name, val) {
      this._attrs.set(name, String(val));
    }
    blur() {}
    play() {}
    getContext() {
      return {
        fillStyle: '',
        globalAlpha: 1,
        clearRect() {},
        fillRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        fill() {},
        drawImage() {},
      };
    }
  }

  const elements = new Map();
  function getEl(id) {
    if (!elements.has(id)) {
      elements.set(id, new MockHTMLElement('div', id));
    }
    return elements.get(id);
  }

  const mockDocument = {
    getElementById: (id) => getEl(id),
    createElement: (tag) => new MockHTMLElement(tag),
    addEventListener() {},
    removeEventListener() {},
  };

  class MockStats {
    constructor() {
      this.domElement = new MockHTMLElement('div', 'stats');
    }
    update() {}
    current() {
      return 60;
    }
  }

  class MockDate extends Date {
    constructor(...args) {
      if (args.length === 0) {
        super(virtualNowMs);
      } else {
        super(...args);
      }
    }
    static now() {
      return virtualNowMs;
    }
  }

  const mockMath = Object.create(Math);
  mockMath.random = prng;

  const sandbox = {
    console,
    Math: mockMath,
    Date: MockDate,
    HTMLElement: MockHTMLElement,
    document: mockDocument,
    Stats: MockStats,
    localStorage: {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  };
  sandbox.window = sandbox;

  const context = vm.createContext(sandbox);
  vm.runInContext(commonJs, context, { filename: 'common.js' });

  let gameOptions = null;
  context.Game.run = function interceptedRun(options) {
    gameOptions = options;
    if (typeof options.ready === 'function') {
      options.ready([{}, {}]);
    }
  };

  vm.runInContext(gameJs, context, { filename: 'v4.final.inline.js' });

  if (!gameOptions || typeof gameOptions.update !== 'function') {
    throw new Error('Failed to intercept Game.run update handler');
  }

  let frame = 0;
  let lapCount = 0;
  let prevPosition = context.position;
  let cumulativeDistance = 0;
  let offRoadFrames = 0;
  let carCollisionFrames = 0;
  let spriteCollisionFrames = 0;

  function step(action) {
    const a = normalizeAction(action);
    context.keyFaster = a.up;
    context.keySlower = a.down;
    context.keyLeft = a.left;
    context.keyRight = a.right;

    const prePos = context.position;
    const preSpeed = context.speed;
    const preX = context.playerX;

    virtualNowMs += FIXED_DT * 1000;
    gameOptions.update(FIXED_DT);
    frame += 1;

    const postPos = context.position;
    const trackLen = context.trackLength;
    let deltaPos = postPos - prePos;
    if (deltaPos < -trackLen / 2) {
      deltaPos += trackLen;
    } else if (deltaPos > trackLen / 2) {
      deltaPos -= trackLen;
    }
    cumulativeDistance += deltaPos;

    if (postPos > context.playerZ && prevPosition < context.playerZ && frame > 10) {
      lapCount += 1;
    }
    prevPosition = postPos;

    if (Math.abs(context.playerX) > 1) {
      offRoadFrames += 1;
    }
    if (preSpeed > 0 && context.speed < preSpeed * 0.65 && Math.abs(preX) <= 1) {
      carCollisionFrames += 1;
    }
    if (preSpeed > 0 && context.speed === context.maxSpeed / 5 && Math.abs(preX) > 1) {
      spriteCollisionFrames += 1;
    }

    return getState();
  }

  function getState() {
    const segIdx = Math.floor((context.position + context.playerZ) / context.segmentLength) % context.segments.length;
    return {
      frame,
      time_s: frame * FIXED_DT,
      position: context.position,
      playerX: context.playerX,
      playerZ: context.playerZ,
      speed: context.speed,
      maxSpeed: context.maxSpeed,
      segmentIndex: segIdx,
      segmentCount: context.segments.length,
      segmentLength: context.segmentLength,
      trackLength: context.trackLength,
      curve: context.segments[segIdx].curve,
      currentLapTime: context.currentLapTime,
      lastLapTime: context.lastLapTime,
      lapCount,
      cumulativeDistance,
      offRoadFrames,
      carCollisionFrames,
      spriteCollisionFrames,
    };
  }

  function getCanonicalHashPayload() {
    const s = getState();
    const carSample = context.cars.slice(0, 12).map((c) => [
      Number(c.z.toFixed(4)),
      Number(c.offset.toFixed(6)),
      Number(c.speed.toFixed(4)),
    ]);
    return {
      commit_sha: commitSha,
      seed: Number(seed) >>> 0,
      tick_rate_hz: TICK_RATE_HZ,
      frame: s.frame,
      position: Number(s.position.toFixed(6)),
      playerX: Number(s.playerX.toFixed(6)),
      speed: Number(s.speed.toFixed(6)),
      currentLapTime: Number(s.currentLapTime.toFixed(6)),
      lastLapTime: s.lastLapTime === null ? null : Number(s.lastLapTime.toFixed(6)),
      lapCount: s.lapCount,
      cumulativeDistance: Number(s.cumulativeDistance.toFixed(6)),
      carSample,
    };
  }

  function getDeterminismHash() {
    const payload = JSON.stringify(getCanonicalHashPayload());
    const digest = crypto.createHash('sha256').update(payload).digest('hex');
    return `sha256:${digest}`;
  }

  return {
    commitSha,
    tickRateHz: TICK_RATE_HZ,
    fixedDt: FIXED_DT,
    context,
    step,
    getState,
    getDeterminismHash,
    getCanonicalHashPayload,
  };
}

module.exports = {
  DEFAULT_REPO_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  FIXED_DT,
  normalizeAction,
  encodeAction,
  createRacerEnv,
};
