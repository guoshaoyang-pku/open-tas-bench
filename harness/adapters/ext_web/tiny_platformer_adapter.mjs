// Headless deterministic Node.js VM adapter for jakesgordon/javascript-tiny-platformer (MIT)
// Upstream commit: 50cbd06c410efe768b7c76f4458387a194130339
// Runs unmodified upstream platformer.js inside node:vm with minimal DOM/Canvas/XHR stubs
// and fixed timestep dt = step = 1/60s. Zero external npm dependencies.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPSTREAM_REPO = 'jakesgordon/javascript-tiny-platformer';
export const UPSTREAM_COMMIT = '50cbd06c410efe768b7c76f4458387a194130339';
export const GAME_ID = 'ext-tiny-platformer';
export const LEVEL_ID = 'level-json-default';
export const TICK_RATE_HZ = 60;
export const FIXED_DT = 1 / TICK_RATE_HZ;

const UPSTREAM_DIR = path.join(__dirname, 'tiny_platformer', 'upstream');
const PLATFORMER_JS = fs.readFileSync(path.join(UPSTREAM_DIR, 'platformer.js'), 'utf8');
const LEVEL_JSON = JSON.parse(fs.readFileSync(path.join(UPSTREAM_DIR, 'level.json'), 'utf8'));

// Action bitmask: 1=left, 2=right, 4=jump
export const ACT_NONE = 0;
export const ACT_LEFT = 1;
export const ACT_RIGHT = 2;
export const ACT_JUMP = 4;

// Inject read/step hooks right before the closing `})();` of upstream platformer.js
// without mutating the vendored file on disk or altering any physics logic.
function buildInstrumentedSource() {
  const idx = PLATFORMER_JS.lastIndexOf('})();');
  if (idx === -1) {
    throw new Error('Could not find closing IIFE marker in platformer.js');
  }
  const hook = `
  globalThis.__EXT_TP__ = {
    step: step,
    MAP: MAP,
    TILE: TILE,
    setup: function(map) {
      player = {};
      monsters = [];
      treasure = [];
      cells = [];
      setup(map);
    },
    setInputMask: function(mask) {
      player.left = Boolean(mask & 1);
      player.right = Boolean(mask & 2);
      player.jump = Boolean(mask & 4);
    },
    tick: function() {
      update(step);
    },
    getState: function() {
      return {
        player: {
          x: player.x,
          y: player.y,
          dx: player.dx,
          dy: player.dy,
          left: Boolean(player.left),
          right: Boolean(player.right),
          jump: Boolean(player.jump),
          jumping: Boolean(player.jumping),
          falling: Boolean(player.falling),
          collected: player.collected,
          killed: player.killed
        },
        monsters: monsters.map(function(m) {
          return {
            x: m.x,
            y: m.y,
            dx: m.dx,
            dy: m.dy,
            left: Boolean(m.left),
            right: Boolean(m.right),
            dead: Boolean(m.dead)
          };
        }),
        treasure: treasure.map(function(t) {
          return {
            x: t.x,
            y: t.y,
            collected: Boolean(t.collected)
          };
        })
      };
    }
  };
`;
  return PLATFORMER_JS.slice(0, idx) + hook + PLATFORMER_JS.slice(idx);
}

const INSTRUMENTED_SOURCE = buildInstrumentedSource();
const COMPILED_SCRIPT = new vm.Script(INSTRUMENTED_SOURCE, {
  filename: 'tiny_platformer/upstream/platformer.js'
});

export function createInstance(levelData = LEVEL_JSON) {
  const noop = () => {};
  const ctx2d = {
    clearRect: noop,
    fillRect: noop,
    fillStyle: '',
    globalAlpha: 1
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx2d
  };
  const doc = {
    getElementById: () => canvas,
    addEventListener: noop
  };
  function FakeFPSMeter() {}
  FakeFPSMeter.prototype.tickStart = noop;
  FakeFPSMeter.prototype.tick = noop;

  // Prevent automatic async XHR level load and rAF loop; we drive setup() and tick() explicitly.
  function FakeXHR() {}
  FakeXHR.prototype.open = noop;
  FakeXHR.prototype.send = noop;

  const sandbox = {
    window: {
      requestAnimationFrame: noop,
      performance: { now: () => 0 },
      setTimeout: noop
    },
    document: doc,
    FPSMeter: FakeFPSMeter,
    XMLHttpRequest: FakeXHR,
    requestAnimationFrame: noop,
    Math,
    JSON,
    Object,
    Array,
    Boolean,
    Number,
    String
  };
  sandbox.globalThis = sandbox;

  const context = vm.createContext(sandbox);
  COMPILED_SCRIPT.runInContext(context);
  const api = sandbox.__EXT_TP__;
  api.setup(JSON.parse(JSON.stringify(levelData)));

  return {
    api,
    step(mask = 0) {
      api.setInputMask(mask);
      api.tick();
      return api.getState();
    },
    state() {
      return api.getState();
    }
  };
}

export function hashState(state, frameCount) {
  const payload = JSON.stringify({ frames: frameCount, state });
  return 'sha256:' + crypto.createHash('sha256').update(payload).digest('hex');
}

export function runTape(actions, levelData = LEVEL_JSON) {
  const inst = createInstance(levelData);
  const trajHash = crypto.createHash('sha256');
  let maxRightX = 0;
  let state = inst.state();

  for (let i = 0; i < actions.length; i++) {
    state = inst.step(actions[i]);
    if (state.player.x > maxRightX) maxRightX = state.player.x;
    trajHash.update(
      `${i}:${state.player.x.toFixed(6)},${state.player.y.toFixed(6)},${state.player.collected},${state.player.killed}|`
    );
  }

  const finalStateHash = hashState(state, actions.length);
  const trajectoryHash = 'sha256:' + trajHash.digest('hex');
  return {
    frames: actions.length,
    state,
    maxRightX,
    collected: state.player.collected,
    killed: state.player.killed,
    score: state.player.collected * 100 + state.player.killed * 250,
    finalStateHash,
    trajectoryHash
  };
}

export function getLevelData() {
  return LEVEL_JSON;
}
