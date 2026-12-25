'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch5/ricochet-robot';
const PINNED_SHA = '345679d179020e06381f28c9a86580777d7656de';
const GAME_ID = 'ext_ricochet_robot';
const LEVEL_ID = 'default-16x16-yellow-11-9';
const TICK_RATE_HZ = 0; // Turn-based / move-indexed
const GRID_SIZE = 16;

const ROBOT_NAMES = ['blue', 'red', 'yellow', 'green'];
const DIR_NAMES = ['UP', 'DOWN', 'RIGHT', 'LEFT'];
const DIR_TOKEN_TO_IDX = { U: 0, D: 1, R: 2, L: 3 };
const DIR_IDX_TO_TOKEN = ['U', 'D', 'R', 'L'];

let cachedSources = null;
function loadUpstreamSources(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  if (cachedSources && cachedSources.dir === upstreamDir) {
    return cachedSources;
  }
  const confDir = path.join(upstreamDir, 'jsonConfiguration');
  cachedSources = {
    dir: upstreamDir,
    jsonManagerCode: fs.readFileSync(path.join(upstreamDir, 'js', 'jsonManager.js'), 'utf8'),
    tableManagerCode: fs.readFileSync(path.join(upstreamDir, 'js', 'tableManager.js'), 'utf8'),
    robotManagerCode: fs.readFileSync(path.join(upstreamDir, 'js', 'robotManager.js'), 'utf8'),
    wallJson: JSON.parse(fs.readFileSync(path.join(confDir, 'wall.json'), 'utf8')),
    robotsJson: JSON.parse(fs.readFileSync(path.join(confDir, 'robots.json'), 'utf8')),
    destinationJson: JSON.parse(fs.readFileSync(path.join(confDir, 'destination.json'), 'utf8')),
  };
  return cachedSources;
}

function createHeadlessJQuery(jsonFiles) {
  const elements = new Map();

  function getOrCreateEl(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        classes: new Set(),
        dataStore: {},
        attrs: {},
        styles: {},
        children: [],
        htmlContent: '',
      });
    }
    return elements.get(id);
  }

  function makeWrapper(elOrList) {
    const list = Array.isArray(elOrList) ? elOrList : elOrList ? [elOrList] : [];
    const wrapper = {
      length: list.length,
      addClass(cls) {
        for (const el of list) el.classes.add(cls);
        return wrapper;
      },
      removeClass(cls) {
        for (const el of list) el.classes.delete(cls);
        return wrapper;
      },
      hasClass(cls) {
        return list.length > 0 && list[0].classes.has(cls);
      },
      data(key, val) {
        if (arguments.length === 1) {
          return list.length > 0 ? list[0].dataStore[key] : undefined;
        }
        for (const el of list) el.dataStore[key] = val;
        return wrapper;
      },
      css(prop, val) {
        if (typeof prop === 'object' && prop !== null) {
          for (const el of list) Object.assign(el.styles, prop);
        } else if (arguments.length === 2) {
          for (const el of list) el.styles[prop] = val;
        } else if (list.length > 0) {
          return list[0].styles[prop];
        }
        return wrapper;
      },
      offset() {
        return { top: 0, left: 0 };
      },
      width() {
        return 50;
      },
      height() {
        return 50;
      },
      html(content) {
        if (arguments.length === 0) {
          return list.length > 0 ? list[0].htmlContent : '';
        }
        for (const el of list) el.htmlContent = String(content);
        return wrapper;
      },
      appendTo(target) {
        const targetId = typeof target === 'string' && target.startsWith('#') ? target.slice(1) : null;
        if (targetId) {
          const parent = getOrCreateEl(targetId);
          for (const el of list) parent.children.push(el);
        }
        return wrapper;
      },
      remove() {
        for (const el of list) {
          if (el.id) elements.delete(el.id);
        }
        return wrapper;
      },
      prop() {
        return wrapper;
      },
      off() {
        return wrapper;
      },
      click() {
        return wrapper;
      },
      animate(_props, optsOrDuration, maybeCb) {
        // Execute completion callback synchronously for deterministic headless stepping.
        if (optsOrDuration && typeof optsOrDuration === 'object' && typeof optsOrDuration.complete === 'function') {
          optsOrDuration.complete();
        } else if (typeof maybeCb === 'function') {
          maybeCb();
        }
        return wrapper;
      },
    };
    return wrapper;
  }

  function $(selectorOrTag, attrs) {
    if (typeof selectorOrTag === 'object' && selectorOrTag !== null) {
      // $(document) stub
      return makeWrapper({
        id: '__document__',
        classes: new Set(),
        dataStore: {},
        attrs: {},
        styles: {},
        children: [],
        htmlContent: '',
      });
    }
    if (typeof selectorOrTag === 'string' && selectorOrTag.startsWith('<')) {
      const id = attrs && attrs.id ? String(attrs.id) : `__tmp_${elements.size}`;
      const el = getOrCreateEl(id);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          if (k === 'data-destination' || k.startsWith('data-')) {
            el.dataStore[k.slice(5)] = v;
          } else if (k === 'class') {
            for (const c of String(v).split(/\s+/).filter(Boolean)) el.classes.add(c);
          } else {
            el.attrs[k] = v;
          }
        }
      }
      return makeWrapper(el);
    }
    if (typeof selectorOrTag === 'string' && selectorOrTag.startsWith('#')) {
      const id = selectorOrTag.slice(1);
      if (elements.has(id)) return makeWrapper(elements.get(id));
      // Return empty wrapper for missing element (matches jQuery)
      return makeWrapper([]);
    }
    return makeWrapper([]);
  }

  $.getJSON = function getJSON(filename, cb) {
    const key = path.basename(filename);
    const data = jsonFiles[key];
    if (data !== undefined) {
      cb(JSON.parse(JSON.stringify(data)));
    }
    return { fail() {} };
  };

  return { $, elements };
}

function parseActionToken(token) {
  if (typeof token !== 'string') {
    throw new Error(`Invalid action token type: ${typeof token}`);
  }
  const parts = token.split(':');
  if (parts.length !== 2) {
    throw new Error(`Invalid action token format (expected robot:U|D|R|L): ${token}`);
  }
  const [robot, dirTok] = parts;
  if (!ROBOT_NAMES.includes(robot)) {
    throw new Error(`Unknown robot "${robot}" in action token: ${token}`);
  }
  const dir = DIR_TOKEN_TO_IDX[dirTok];
  if (dir === undefined) {
    throw new Error(`Unknown direction "${dirTok}" in action token: ${token}`);
  }
  return { robot, dir, dirTok };
}

function createRicochetEnv({ upstreamDir = DEFAULT_UPSTREAM_DIR } = {}) {
  const sources = loadUpstreamSources(upstreamDir);
  const { $, elements } = createHeadlessJQuery({
    'wall.json': sources.wallJson,
    'robots.json': sources.robotsJson,
    'destination.json': sources.destinationJson,
  });

  // Enforce zero RNG usage by throwing if Math.random is ever called.
  const strictMath = Object.create(Math);
  strictMath.random = () => {
    throw new Error('Unexpected Math.random() call in deterministic Ricochet Robots adapter');
  };

  let moveSteps = [];
  let winFlag = false;

  const sandbox = {
    $,
    document: {},
    Math: strictMath,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    parseInt,
    parseFloat,
    isNaN,
    console,
    debug() {},
    error(msg) {
      throw new Error(`Upstream error: ${msg}`);
    },
    row: GRID_SIZE,
    col: GRID_SIZE,
    offsetTOP: 0,
    offsetLEFT: 0,
    cellSizeH: 53,
    cellSizeW: 53,
    robotNAME: [...ROBOT_NAMES],
    lastRobotClick: null,
    NUMERO_MOSSE: 0,
    JOLLY: 'jolly',
    DIREZIONI: [...DIR_NAMES],
    ROBOT_ANIMATE_MUOVI: 0,
    MOVE_DONE: false,
    WINNER: false,
    updateData() {},
    fm: {
      writeStep(robotID, dirName) {
        moveSteps.push(`${robotID}:${dirName}`);
      },
      writeEND() {
        winFlag = true;
      },
    },
    over: {
      baseOverlay() {},
    },
    gen: {
      checkReloadGame() {},
    },
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(sources.jsonManagerCode, context, { filename: 'jsonManager.js' });
  vm.runInContext(sources.tableManagerCode, context, { filename: 'tableManager.js' });
  vm.runInContext(sources.robotManagerCode, context, { filename: 'robotManager.js' });
  vm.runInContext(
    `
    var jsM = new jsonManager(row, col, 'jsonConfiguration/wall.json', 'jsonConfiguration/destination.json');
    var robM = new robotManager('core', 'jsonConfiguration/robots.json', robotNAME);
    var tabM = new tableManager('core', robM, robotNAME);
    jsM.generateBaseJson(tabM);
    `,
    context
  );

  function getRobotPositions() {
    const pos = {};
    for (const name of ROBOT_NAMES) {
      const el = elements.get(name);
      if (!el) throw new Error(`Robot element missing: ${name}`);
      pos[name] = {
        row: el.dataStore.actualrow,
        col: el.dataStore.actualcol,
      };
    }
    return pos;
  }

  function getBoardWalls() {
    const grid = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      const rowArr = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        const el = elements.get(`r${r}_c${c}`);
        if (!el) throw new Error(`Cell element missing: r${r}_c${c}`);
        rowArr.push({
          top: el.classes.has('topWall') ? 1 : 0,
          bottom: el.classes.has('bottomWall') ? 1 : 0,
          left: el.classes.has('leftWall') ? 1 : 0,
          right: el.classes.has('rightWall') ? 1 : 0,
          special: el.classes.has('specialCenter') ? 1 : 0,
          destination: el.dataStore.destination,
        });
      }
      grid.push(rowArr);
    }
    return grid;
  }

  function getDestination() {
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const el = elements.get(`r${r}_c${c}`);
        const dest = el && el.dataStore.destination;
        if (dest && dest !== '0' && dest !== 'undefined') {
          return { row: r, col: c, color: dest };
        }
      }
    }
    throw new Error('No destination cell found on board');
  }

  function step(actionToken) {
    const { robot, dir } = parseActionToken(actionToken);
    const before = getRobotPositions();
    const res = vm.runInContext(`robM.muovi(${JSON.stringify(robot)}, ${dir});`, context);
    const after = getRobotPositions();
    const moved =
      before[robot].row !== after[robot].row || before[robot].col !== after[robot].col;
    return {
      robot,
      dir,
      from: before[robot],
      to: { row: res[0], col: res[1] },
      moved,
      win: Boolean(sandbox.WINNER || winFlag),
    };
  }

  function getMetrics() {
    const robots = getRobotPositions();
    const dest = getDestination();
    const win = Boolean(sandbox.WINNER || winFlag);
    return {
      win,
      moves: sandbox.NUMERO_MOSSE,
      destination: dest,
      robots,
      step_log_length: moveSteps.length,
    };
  }

  function computeHash(actionList) {
    const m = getMetrics();
    const payload = {
      game_id: GAME_ID,
      commit_sha: PINNED_SHA,
      level_id: LEVEL_ID,
      win: m.win,
      moves: m.moves,
      destination: m.destination,
      robots: m.robots,
      actions: actionList,
    };
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  return {
    step,
    getRobotPositions,
    getBoardWalls,
    getDestination,
    getMetrics,
    computeHash,
    isWin: () => Boolean(sandbox.WINNER || winFlag),
    getMoves: () => sandbox.NUMERO_MOSSE,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  GRID_SIZE,
  ROBOT_NAMES,
  DIR_NAMES,
  DIR_TOKEN_TO_IDX,
  DIR_IDX_TO_TOKEN,
  parseActionToken,
  createRicochetEnv,
};
