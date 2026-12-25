'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch6/javascript-snakes';
const PINNED_SHA = '4ed98daa36d1c219576dabd3e67bc19236ab2b0b';
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const EPOCH_MS = 1700000000000;
const DEFAULT_WIDTH = 960;
const DEFAULT_HEIGHT = 720;

const SIMULATION_FILES = [
  'js/game/vendor/state-machine.js',
  'js/game/base.js',
  'js/game/game.js',
  'js/game/math.js',
  'js/game/vector.js',
  'js/game/key.js',
  'js/snakes.js',
];

function makeSeededLcg(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadUpstreamScripts(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  return SIMULATION_FILES.map((relPath) => ({
    filename: relPath,
    code: fs.readFileSync(path.join(upstreamDir, relPath), 'utf8'),
  }));
}

function makeStubCtx() {
  return {
    save() {},
    restore() {},
    translate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    measureText(text) {
      return { width: String(text || '').length * 8 };
    },
    globalAlpha: 1.0,
    fillStyle: '#000',
    strokeStyle: '#000',
  };
}

function createSnakesEnv({
  seed = 42,
  difficultyIndex = 1, // Normal (dstep=0.07, dscore=1.00)
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  tickRateHz = TICK_RATE_HZ,
  upstreamDir = DEFAULT_UPSTREAM_DIR,
} = {}) {
  const scripts = loadUpstreamScripts(upstreamDir);
  const dt = 1 / tickRateHz;
  let nowMs = EPOCH_MS;

  // Deterministic virtual timer queue (no wall-clock timers ever run).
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
  function flushTimers() {
    let safety = 0;
    while (safety++ < 64) {
      let earliest = null;
      for (const entry of timers.values()) {
        if (entry.dueMs <= nowMs) {
          if (
            !earliest ||
            entry.dueMs < earliest.dueMs ||
            (entry.dueMs === earliest.dueMs && entry.id < earliest.id)
          ) {
            earliest = entry;
          }
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      if (typeof earliest.fn === 'function') {
        earliest.fn();
      }
    }
  }

  // Deterministic virtual requestAnimationFrame queue (never touches wall clock).
  let nextRafId = 1;
  const rafQueue = new Map();
  function virtualRequestAnimationFrame(fn) {
    const id = nextRafId++;
    if (typeof fn === 'function') {
      rafQueue.set(id, fn);
    }
    return id;
  }
  function virtualCancelAnimationFrame(id) {
    rafQueue.delete(id);
  }

  function FakeHTMLElement(tagOrId) {
    this.tagName = String(tagOrId || 'DIV').toUpperCase();
    this.id = '';
    this.className = '';
    this.value = '';
    this.innerHTML = '';
    this.textContent = '';
    this.tabIndex = 0;
    this.width = width;
    this.height = height;
    this.offsetWidth = width;
    this.offsetHeight = height;
    this.style = { display: '', visibility: '', cssText: '' };
    this._listeners = new Map();
    this._children = [];
    this.parentNode = null;
    this._src = '';
    Object.defineProperty(this, 'src', {
      get: () => this._src,
      set: (v) => {
        this._src = String(v || '');
        const loadHandlers = this._listeners.get('load') || [];
        for (const fn of loadHandlers) fn({ target: this });
      },
      enumerable: true,
      configurable: true,
    });
  }
  FakeHTMLElement.prototype = {
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!this._listeners.has(type)) return;
      this._listeners.set(type, this._listeners.get(type).filter((h) => h !== fn));
    },
    on(type, fn) {
      this.addEventListener(type, fn);
      return this;
    },
    down() {
      return makeStubElement('child');
    },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = this;
        this._children.push(child);
      }
      return child;
    },
    append(child) {
      return this.appendChild(child);
    },
    removeChildren() {
      this._children.length = 0;
      return this;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: this.width, bottom: this.height, width: this.width, height: this.height };
    },
    getContext() {
      return makeStubCtx();
    },
    show() {
      this.style.display = 'block';
      return this;
    },
    hide() {
      this.style.display = 'none';
      return this;
    },
    fadein() {
      return this.show();
    },
    fadeout() {
      return this.hide();
    },
    focus() {
      return this;
    },
    visible() {
      return this.style.display !== 'none';
    },
    update(html) {
      this.innerHTML = String(html == null ? '' : html);
      return this;
    },
    addClassName() {
      return this;
    },
    removeClassName() {
      return this;
    },
    setClassName(c) {
      this.className = String(c || '');
      return this;
    },
    toggleClassName() {
      return this;
    },
  };

  function FakeEvent() {}

  const elements = new Map();
  function makeStubElement(idOrSpec) {
    const el = new FakeHTMLElement(typeof idOrSpec === 'object' ? idOrSpec.tag : idOrSpec);
    if (typeof idOrSpec === 'string') {
      el.id = idOrSpec;
    }
    el.parentNode = {
      appendChild(child) {
        return child;
      },
    };
    return el;
  }

  function getElement(idOrSpec) {
    if (typeof idOrSpec === 'string') {
      if (!elements.has(idOrSpec)) {
        elements.set(idOrSpec, makeStubElement(idOrSpec));
      }
      return elements.get(idOrSpec);
    }
    if (idOrSpec && typeof idOrSpec === 'object') {
      if (idOrSpec instanceof FakeHTMLElement || idOrSpec === documentStub || idOrSpec === windowStub) {
        return idOrSpec;
      }
      return makeStubElement(idOrSpec);
    }
    return makeStubElement('anon');
  }

  const documentStub = {
    body: makeStubElement('body'),
    documentElement: { offsetWidth: width, offsetHeight: height },
    getElementById: getElement,
    getElementsByTagName() {
      return [makeStubElement('head')];
    },
    createElement(tag) {
      return makeStubElement(tag);
    },
    addEventListener() {},
    removeEventListener() {},
    on() {
      return this;
    },
  };

  const windowStub = {
    innerWidth: width,
    innerHeight: height,
    localStorage: {},
    addEventListener() {},
    removeEventListener() {},
    on() {
      return this;
    },
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: virtualRequestAnimationFrame,
    cancelAnimationFrame: virtualCancelAnimationFrame,
  };

  const navigatorStub = { userAgent: 'Mozilla/5.0 (Headless; open-tas-bench)' };

  const seededRandom = makeSeededLcg(seed);
  const vmMath = Object.create(Math);
  vmMath.random = seededRandom;

  const RealDate = Date;
  function FakeDate(...args) {
    if (args.length === 0) return new RealDate(nowMs);
    return new RealDate(...args);
  }
  FakeDate.now = () => nowMs;
  FakeDate.prototype = RealDate.prototype;

  // Silent no-op AudioFX stub (never loads or touches any audio asset).
  function FakeAudioFX(_name, _options, onload) {
    if (typeof onload === 'function') onload();
    return {
      play() {},
      stop() {},
    };
  }
  FakeAudioFX.enabled = false;

  // Silent no-op Stats stub.
  function FakeStats() {
    this.domElement = makeStubElement('stats');
  }
  FakeStats.prototype.update = function update() {};

  // Silent no-op Animator stub (prevents sparkle timers from using wall-clock time).
  function FakeAnimator() {}
  FakeAnimator.tx = { easeOut: (p) => p };
  FakeAnimator.prototype.addSubject = function addSubject() {};
  FakeAnimator.prototype.play = function play() {};

  const sandbox = {
    document: documentStub,
    window: windowStub,
    navigator: navigatorStub,
    HTMLElement: FakeHTMLElement,
    Event: FakeEvent,
    $: getElement,
    AudioFX: FakeAudioFX,
    Stats: FakeStats,
    Animator: FakeAnimator,
    Math: vmMath,
    Date: FakeDate,
    setTimeout: virtualSetTimeout,
    clearTimeout: virtualClearTimeout,
    requestAnimationFrame: virtualRequestAnimationFrame,
    cancelAnimationFrame: virtualCancelAnimationFrame,
    console,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Infinity,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
  };
  windowStub.document = documentStub;
  windowStub.navigator = navigatorStub;
  windowStub.Math = vmMath;
  windowStub.Date = FakeDate;

  const context = vm.createContext(sandbox);
  for (const script of scripts) {
    vm.runInContext(script.code, context, { filename: script.filename });
  }

  // Minimal stubs for DOM-only modules (Game.Event, Game.Menu) and headless runner start.
  vm.runInContext(
    `
    Game.Event = { stop: function() { return false; } };
    Game.Menu = Class.create({
      initialize: function() {},
      fadein: function() {},
      fadeout: function() {},
      focus: function() {}
    });
    // Override Runner.start to prevent scheduling an autonomous loop; step() drives update(dt).
    Game.Runner.prototype.start = function() { this.stop = function() {}; };
    var __game = Snakes();
    __game.resetDifficulty(${Number(difficultyIndex)});
    __game.newGame();
    `,
    context,
    { filename: 'adapter_init.js' }
  );

  let tick = 0;
  let fruitsEaten = 0;
  let maxLength = vm.runInContext('__game.snake.length', context);

  function step(actionToken = 'N') {
    if (actionToken === 'U') vm.runInContext('__game.snake.move(DIR.UP);', context);
    else if (actionToken === 'D') vm.runInContext('__game.snake.move(DIR.DOWN);', context);
    else if (actionToken === 'L') vm.runInContext('__game.snake.move(DIR.LEFT);', context);
    else if (actionToken === 'R') vm.runInContext('__game.snake.move(DIR.RIGHT);', context);

    const prevFruitX = vm.runInContext('__game.fruit.pos.x', context);
    const prevFruitY = vm.runInContext('__game.fruit.pos.y', context);
    const prevScore = vm.runInContext('__game.score.score', context);

    nowMs += dt * 1000;
    flushTimers();
    vm.runInContext(`__game.update(${dt});`, context);

    const nextFruitX = vm.runInContext('__game.fruit.pos.x', context);
    const nextFruitY = vm.runInContext('__game.fruit.pos.y', context);
    const nextScore = vm.runInContext('__game.score.score', context);
    const curLength = vm.runInContext('__game.snake.length', context);

    if (nextScore > prevScore || nextFruitX !== prevFruitX || nextFruitY !== prevFruitY) {
      fruitsEaten += 1;
    }
    if (curLength > maxLength) {
      maxLength = curLength;
    }

    tick += 1;
    return vm.runInContext("__game.is('game')", context);
  }

  function getState() {
    return vm.runInContext(
      `({
        state: __game.current,
        alive: __game.is('game'),
        w: __game.w,
        h: __game.h,
        score: __game.score.score,
        vscore: __game.score.vscore,
        length: __game.snake.length,
        growth: __game.snake.growth,
        dir: __game.snake.dir,
        moves: __game.snake.moves.slice(),
        dt_acc: __game.snake.dt,
        dstep: __game.snake.dstep,
        head: { x: __game.snake.head.x, y: __game.snake.head.y },
        tail: { x: __game.snake.tail.x, y: __game.snake.tail.y },
        fruit: { x: __game.fruit.pos.x, y: __game.fruit.pos.y },
        walls: __game.court.walls.map(function(p) { return { x: p.x, y: p.y }; }),
        segments: (function() {
          var out = [];
          var s = __game.snake.head;
          while (s) {
            out.push({ x: s.x, y: s.y });
            s = s.next;
          }
          return out;
        })()
      })`,
      context
    );
  }

  function getMetrics() {
    const st = getState();
    return {
      state: st.state,
      alive: st.alive,
      score: st.score,
      snake_length: st.length,
      max_length: maxLength,
      fruits_eaten: fruitsEaten,
      tick,
      head_x: st.head.x,
      head_y: st.head.y,
      fruit_x: st.fruit.x,
      fruit_y: st.fruit.y,
    };
  }

  function computeHash(actionList) {
    const metrics = getMetrics();
    const payload = {
      game_id: 'ext_js_snakes',
      commit_sha: PINNED_SHA,
      seed,
      tick_rate_hz: tickRateHz,
      metrics,
      actions: actionList,
    };
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  return {
    step,
    getState,
    getMetrics,
    computeHash,
    getTick: () => tick,
    pinnedSha: PINNED_SHA,
    tickRateHz,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  TICK_RATE_HZ,
  DT,
  SIMULATION_FILES,
  makeSeededLcg,
  createSnakesEnv,
};
