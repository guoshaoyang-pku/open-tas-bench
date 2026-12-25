#!/usr/bin/env node
/**
 * Headless deterministic Node.js VM adapter for wayou/t-rex-runner.
 * Drives unmodified upstream index.js (pinned SHA 5455bfa408ec6b707c7300ff194b7390733a766d)
 * with stubbed requestAnimationFrame, virtual 60Hz clock, minimal DOM/Canvas/AudioContext,
 * and seeded Math.random().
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

const UPSTREAM_DIR = process.env.TREX_UPSTREAM_DIR || '/tmp/open-tas-ext-batch2/t-rex-runner';
const PINNED_SHA = '5455bfa408ec6b707c7300ff194b7390733a766d';
const GAME_ID = 'ext_trex';
const LEVEL_ID = 'default-endless';
const TICK_RATE_HZ = 60;
const DT_MS = 1000 / TICK_RATE_HZ;
const DEFAULT_SEED = 42;
const DEFAULT_MAX_TICKS = 3600; // 60 seconds at 60 Hz

function verifyUpstreamSha(dir) {
  const indexPath = path.join(dir, 'index.js');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing upstream index.js at ${indexPath}`);
  }
  const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (sha !== PINNED_SHA) {
    throw new Error(`Upstream SHA mismatch: expected ${PINNED_SHA}, got ${sha}`);
  }
  return { indexPath, sha };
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

function makeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!fn) return;
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt.type);
      if (!list) return;
      for (const listener of [...list]) {
        if (typeof listener === 'function') {
          listener.call(this, evt);
        } else if (listener && typeof listener.handleEvent === 'function') {
          listener.handleEvent(evt);
        }
      }
    },
  };
}

function makeClassList() {
  const set = new Set();
  return {
    add(...names) { for (const n of names) set.add(n); },
    remove(...names) { for (const n of names) set.delete(n); },
    contains(name) { return set.has(name); },
    toggle(name, force) {
      const shouldAdd = force === undefined ? !set.has(name) : Boolean(force);
      if (shouldAdd) set.add(name); else set.delete(name);
      return shouldAdd;
    },
    toString() { return [...set].join(' '); },
  };
}

function makeCanvasContext2D() {
  const noop = () => {};
  return {
    fillStyle: '#f7f7f7',
    strokeStyle: '#000000',
    globalAlpha: 1,
    lineWidth: 1,
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    rect: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    drawImage: noop,
    setTransform: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    putImageData: noop,
    measureText: () => ({ width: 0 }),
    fillText: noop,
  };
}

function createHeadlessHarness(sourceCode, seed) {
  let virtualNow = 0;
  let nextRafId = 1;
  const rafQueue = new Map();
  let nextTimerId = 1;
  const scheduledCallbacks = []; // { at, fn, interval, id, cancelled }

  function scheduleAt(delayMs, fn, intervalMs = null) {
    const id = nextTimerId++;
    scheduledCallbacks.push({
      id,
      at: virtualNow + Math.max(0, delayMs),
      fn,
      interval: intervalMs,
      cancelled: false,
    });
    return id;
  }

  function flushScheduled() {
    let guard = 0;
    while (guard++ < 1000) {
      let earliestIdx = -1;
      let earliestAt = Infinity;
      for (let i = 0; i < scheduledCallbacks.length; i++) {
        const item = scheduledCallbacks[i];
        if (!item.cancelled && item.at <= virtualNow && item.at < earliestAt) {
          earliestAt = item.at;
          earliestIdx = i;
        }
      }
      if (earliestIdx === -1) break;
      const item = scheduledCallbacks[earliestIdx];
      if (item.interval !== null) {
        item.at = virtualNow + item.interval;
      } else {
        scheduledCallbacks.splice(earliestIdx, 1);
      }
      item.fn();
    }
  }

  function makeElement(tagName, id = '', className = '') {
    const target = makeEventTarget();
    const children = [];
    const styleBacking = {
      visibility: 'visible',
      width: '600px',
      height: '150px',
      top: '0px',
      _webkitAnimation: '',
    };
    const el = {
      tagName: tagName.toUpperCase(),
      id,
      className,
      classList: makeClassList(),
      children,
      clientWidth: 600,
      clientHeight: 150,
      offsetWidth: 600,
      offsetHeight: 150,
      innerHTML: '',
      textContent: '',
      complete: true,
      naturalWidth: 1233,
      naturalHeight: 68,
      width: tagName.toLowerCase() === 'canvas' ? 600 : 1233,
      height: tagName.toLowerCase() === 'canvas' ? 150 : 68,
      parentNode: null,
      addEventListener: target.addEventListener,
      removeEventListener: target.removeEventListener,
      dispatchEvent: target.dispatchEvent,
      appendChild(child) {
        children.push(child);
        if (child && typeof child === 'object') child.parentNode = el;
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        return child;
      },
      querySelector(sel) {
        if (sel === '#details-button') return null;
        if (sel === '.icon-offline' || sel === '.icon') return offlineIconEl;
        return null;
      },
      getAttribute() { return null; },
      setAttribute() {},
      getContext(type) {
        if (type === '2d') return makeCanvasContext2D();
        return null;
      },
      style: new Proxy(styleBacking, {
        get(obj, prop) {
          if (prop === 'webkitAnimation') return obj._webkitAnimation;
          return obj[prop];
        },
        set(obj, prop, value) {
          if (prop === 'webkitAnimation') {
            obj._webkitAnimation = value;
            if (typeof value === 'string' && value.includes('intro')) {
              // Match upstream 'intro .4s ease-out 1 both' duration deterministically.
              scheduleAt(400, () => {
                el.dispatchEvent({ type: 'webkitAnimationEnd', target: el, currentTarget: el, preventDefault() {} });
              });
            }
            return true;
          }
          obj[prop] = value;
          return true;
        },
      }),
    };
    return el;
  }

  const offlineIconEl = makeElement('div', '', 'icon icon-offline');
  const outerContainerEl = makeElement('div', '', 'interstitial-wrapper');
  const bodyEl = makeElement('body', '', 'offline');
  const headEl = makeElement('head');
  const sprite1x = makeElement('img', 'offline-resources-1x');
  sprite1x.complete = true;
  sprite1x.width = 1233;
  sprite1x.height = 68;
  const sprite2x = makeElement('img', 'offline-resources-2x');
  sprite2x.complete = true;
  sprite2x.width = 2466;
  sprite2x.height = 136;

  const audioElements = {
    'offline-sound-press': { src: 'data:audio/mpeg;base64,' },
    'offline-sound-hit': { src: 'data:audio/mpeg;base64,' },
    'offline-sound-reached': { src: 'data:audio/mpeg;base64,' },
  };
  const audioTemplate = {
    content: {
      getElementById(id) {
        return audioElements[id] || { src: 'data:audio/mpeg;base64,' };
      },
    },
  };

  const docTarget = makeEventTarget();
  const documentStub = {
    hidden: false,
    webkitHidden: false,
    visibilityState: 'visible',
    body: bodyEl,
    head: headEl,
    createElement: (tag) => makeElement(tag),
    querySelector(sel) {
      if (sel === '.interstitial-wrapper') return outerContainerEl;
      if (sel === '.icon-offline' || sel === '.icon') return offlineIconEl;
      return null;
    },
    getElementById(id) {
      if (id === 'offline-resources-1x') return sprite1x;
      if (id === 'offline-resources-2x') return sprite2x;
      if (id === 'audio-resources') return audioTemplate;
      return null;
    },
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
    dispatchEvent: docTarget.dispatchEvent,
  };

  const winTarget = makeEventTarget();
  class StubAudioContext {
    constructor() {
      this.destination = {};
    }
    decodeAudioData(_buf, _cb) {
      // No-op in headless mode; upstream checks buffer presence before playing.
    }
    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        start() {},
      };
    }
  }

  class StubDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(virtualNow);
      else super(...args);
    }
    static now() {
      return virtualNow;
    }
  }

  const seededRandom = mulberry32(seed);
  const seededMath = Object.create(Math);
  seededMath.random = seededRandom;

  const windowStub = {
    devicePixelRatio: 1,
    innerWidth: 600,
    innerHeight: 150,
    navigator: {
      platform: 'MacIntel',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      vibrate: () => false,
    },
    document: documentStub,
    performance: {
      now: () => virtualNow,
    },
    AudioContext: StubAudioContext,
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
    dispatchEvent: winTarget.dispatchEvent,
    getComputedStyle: () => ({
      paddingLeft: '0px',
      paddingRight: '0px',
      paddingTop: '0px',
      paddingBottom: '0px',
      getPropertyValue: () => '0px',
    }),
    requestAnimationFrame(cb) {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
    },
    setTimeout: (fn, ms = 0) => scheduleAt(ms, fn, null),
    clearTimeout(id) {
      const item = scheduledCallbacks.find((c) => c.id === id);
      if (item) item.cancelled = true;
    },
    setInterval: (fn, ms = 0) => scheduleAt(ms, fn, Math.max(1, ms)),
    clearInterval(id) {
      const item = scheduledCallbacks.find((c) => c.id === id);
      if (item) item.cancelled = true;
    },
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
  };

  const sandbox = {
    window: windowStub,
    document: documentStub,
    navigator: windowStub.navigator,
    performance: windowStub.performance,
    AudioContext: StubAudioContext,
    Math: seededMath,
    Date: StubDate,
    ArrayBuffer,
    Uint8Array,
    requestAnimationFrame: windowStub.requestAnimationFrame,
    cancelAnimationFrame: windowStub.cancelAnimationFrame,
    setTimeout: windowStub.setTimeout,
    clearTimeout: windowStub.clearTimeout,
    setInterval: windowStub.setInterval,
    clearInterval: windowStub.clearInterval,
    atob: windowStub.atob,
    console,
  };
  Object.assign(windowStub, {
    Math: seededMath,
    Date: StubDate,
    ArrayBuffer,
    Uint8Array,
    console,
  });
  windowStub.window = windowStub;

  const context = vm.createContext(windowStub);
  vm.runInContext(sourceCode, context, { filename: 't-rex-runner/index.js' });

  // Fire DOMContentLoaded to instantiate Runner('.interstitial-wrapper')
  documentStub.dispatchEvent({ type: 'DOMContentLoaded', target: documentStub, preventDefault() {} });

  const runner = context.Runner.instance_;
  if (!runner) {
    throw new Error('Runner.instance_ was not initialized after DOMContentLoaded');
  }

  function dispatchKey(type, keyCode) {
    documentStub.dispatchEvent({
      type,
      keyCode,
      target: documentStub.body,
      preventDefault() {},
    });
  }

  function stepFrame() {
    virtualNow += DT_MS;
    flushScheduled();
    const callbacks = [...rafQueue.values()];
    rafQueue.clear();
    for (const cb of callbacks) {
      cb(virtualNow);
    }
  }

  return {
    runner,
    dispatchKey,
    stepFrame,
    getNow: () => virtualNow,
    getRafCount: () => rafQueue.size,
  };
}

// Actions: 0 = noop, 1 = jump (Space down), 2 = duck (Down down)
function agentBaselineNoop(tick, _runner) {
  return tick === 0 ? 1 : 0;
}

function agentReactiveJump(tick, runner) {
  if (tick === 0) return 1;
  if (!runner.playing || runner.crashed) return 0;

  const tRex = runner.tRex;
  const obstacles = (runner.horizon && runner.horizon.obstacles) || [];
  if (obstacles.length === 0) return 0;

  // Find first obstacle whose trailing edge is still ahead of T-Rex front edge
  let next = null;
  for (const obs of obstacles) {
    if (obs.xPos + obs.width >= tRex.xPos - 2) {
      next = obs;
      break;
    }
  }
  if (!next) return 0;

  const dist = next.xPos - tRex.xPos;
  const speed = runner.currentSpeed || 6;
  const jumpLead = 22 + speed * 11.5;

  const isPtero = next.typeConfig && next.typeConfig.type === 'PTERODACTYL';
  if (isPtero && next.yPos < 75) {
    // High/mid pterodactyl: duck if close, or ignore if very high
    if (next.yPos <= 50) return 0;
    if (dist < jumpLead && dist > -next.width) {
      return 2;
    }
    return 0;
  }

  // Cactus or low pterodactyl: jump when entering trigger window
  if (dist <= jumpLead && dist > -next.width * 0.4) {
    if (!tRex.jumping) return 1;
  }
  return 0;
}

function runEpisode({ sourceCode, seed, maxTicks, agentFn, fixedActions = null }) {
  const harness = createHeadlessHarness(sourceCode, seed);
  const { runner, dispatchKey, stepFrame } = harness;
  const actions = [];
  let prevAction = 0;

  const traceHash = crypto.createHash('sha256');
  let maxObstaclesSeen = 0;

  for (let tick = 0; tick < maxTicks; tick++) {
    const action = fixedActions ? (fixedActions[tick] ?? 0) : agentFn(tick, runner);
    actions.push(action);

    if (action !== prevAction) {
      if (prevAction === 1) dispatchKey('keyup', 32);
      if (prevAction === 2) dispatchKey('keyup', 40);
      if (action === 1) dispatchKey('keydown', 32);
      if (action === 2) dispatchKey('keydown', 40);
      prevAction = action;
    }

    stepFrame();

    const obsCount = (runner.horizon && runner.horizon.obstacles) ? runner.horizon.obstacles.length : 0;
    if (obsCount > maxObstaclesSeen) maxObstaclesSeen = obsCount;

    const actualScore = runner.distanceMeter
      ? runner.distanceMeter.getActualDistance(Math.ceil(runner.distanceRan))
      : Math.floor(runner.distanceRan);

    traceHash.update(
      `${tick}|${action}|${runner.distanceRan.toFixed(6)}|${runner.currentSpeed.toFixed(6)}|${runner.tRex.yPos.toFixed(4)}|${obsCount}|${runner.crashed ? 1 : 0}|${actualScore}\n`
    );

    if (runner.crashed) {
      break;
    }
  }

  const finalScore = runner.distanceMeter
    ? runner.distanceMeter.getActualDistance(Math.ceil(runner.distanceRan))
    : Math.floor(runner.distanceRan);

  const traceDigest = traceHash.digest('hex');
  const framesOrMoves = actions.length;
  const canonicalPayload = {
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: framesOrMoves,
    metric_label: 'distance_score',
    higher_is_better: true,
    trace_digest: traceDigest,
  };
  const determinismHash = 'sha256:' + crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload))
    .digest('hex');

  return {
    replay: {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: PINNED_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      final_score: finalScore,
      frames_or_moves: framesOrMoves,
      metric_label: 'distance_score',
      higher_is_better: true,
      determinism_hash: determinismHash,
      agent_id: '',
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Headless Node ${process.version} vm adapter over unmodified wayou/t-rex-runner index.js (seed=${seed}, virtual 60Hz clock, deterministic webkitAnimationEnd intro completion).`,
      extra: {
        crashed: runner.crashed,
        playing_intro: Boolean(runner.playingIntro),
        activated: Boolean(runner.activated),
        distance_ran_raw: Number(runner.distanceRan.toFixed(6)),
        final_speed: Number(runner.currentSpeed.toFixed(6)),
        running_time_ms: Number(runner.runningTime.toFixed(3)),
        max_obstacles_seen: maxObstaclesSeen,
        trace_digest: `sha256:${traceDigest}`,
        action_encoding: { '0': 'noop', '1': 'jump_space', '2': 'duck_down' },
        upstream_repo: 'https://github.com/wayou/t-rex-runner',
        license: 'BSD-3-Clause',
      },
    },
  };
}

function verifyAndEmit(sourceCode, agentId, agentFn, seed, maxTicks, outFile) {
  const run1 = runEpisode({ sourceCode, seed, maxTicks, agentFn });
  const run2 = runEpisode({ sourceCode, seed, maxTicks, agentFn });
  const replayRun = runEpisode({ sourceCode, seed, maxTicks, fixedActions: run1.replay.actions });

  const h1 = run1.replay.determinism_hash;
  const h2 = run2.replay.determinism_hash;
  const h3 = replayRun.replay.determinism_hash;

  if (h1 !== h2 || h1 !== h3) {
    throw new Error(
      `Determinism mismatch for ${agentId}: run1=${h1}, run2=${h2}, replay=${h3}`
    );
  }

  run1.replay.agent_id = agentId;
  run1.replay.verified_double_run = true;
  run1.replay.extra.replay_only_verified = true;

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(run1.replay, null, 2) + '\n', 'utf8');

  return {
    agent_id: agentId,
    out_file: path.relative(REPO_ROOT, outFile),
    final_score: run1.replay.final_score,
    frames_or_moves: run1.replay.frames_or_moves,
    crashed: run1.replay.extra.crashed,
    max_obstacles_seen: run1.replay.extra.max_obstacles_seen,
    final_speed: run1.replay.extra.final_speed,
    running_time_ms: run1.replay.extra.running_time_ms,
    determinism_hash: h1,
    double_run_match: h1 === h2,
    replay_only_match: h1 === h3,
  };
}

function main() {
  const args = process.argv.slice(2);
  const { indexPath } = verifyUpstreamSha(UPSTREAM_DIR);
  const sourceCode = fs.readFileSync(indexPath, 'utf8');

  if (args[0] === '--verify' && args[1]) {
    const replayPath = path.resolve(args[1]);
    const rec = JSON.parse(fs.readFileSync(replayPath, 'utf8'));
    const replayed = runEpisode({
      sourceCode,
      seed: rec.rng_seed,
      maxTicks: rec.actions.length,
      fixedActions: rec.actions,
    });
    const ok = replayed.replay.determinism_hash === rec.determinism_hash;
    console.log(JSON.stringify({
      replay_file: replayPath,
      ok,
      expected: rec.determinism_hash,
      actual: replayed.replay.determinism_hash,
      final_score: replayed.replay.final_score,
      frames_or_moves: replayed.replay.frames_or_moves,
    }, null, 2));
    process.exit(ok ? 0 : 1);
  }

  const seed = DEFAULT_SEED;
  const maxTicks = DEFAULT_MAX_TICKS;

  const baselineResult = verifyAndEmit(
    sourceCode,
    'ext_trex_baseline_noop',
    agentBaselineNoop,
    seed,
    maxTicks,
    path.join(RUNS_DIR, 'ext_trex_baseline_noop_seed42.json')
  );

  const reactiveResult = verifyAndEmit(
    sourceCode,
    'ext_trex_reactive_jump',
    agentReactiveJump,
    seed,
    maxTicks,
    path.join(RUNS_DIR, 'ext_trex_reactive_jump_seed42.json')
  );

  console.log(JSON.stringify({
    upstream_sha: PINNED_SHA,
    seed,
    tick_rate_hz: TICK_RATE_HZ,
    max_ticks: maxTicks,
    results: [baselineResult, reactiveResult],
  }, null, 2));
}

main();
