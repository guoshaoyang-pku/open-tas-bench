import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const UPSTREAM_REPO = 'increpare/PuzzleScript';
export const UPSTREAM_URL = 'https://github.com/increpare/PuzzleScript';
export const UPSTREAM_LICENSE = 'MIT';
export const PINNED_SHA = '8abf7da0ba8a5d183751933387fb23f2be890999';
export const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch2/PuzzleScript';

export const ACTION_NAMES = {
  0: 'up',
  1: 'left',
  2: 'down',
  3: 'right',
  4: 'action',
};

const SOURCE_FILES = [
  'js/storagewrapper.js',
  'js/bitvec.js',
  'js/level.js',
  'js/languageConstants.js',
  'js/globalVariables.js',
  'js/debug.js',
  'js/font.js',
  'js/rng.js',
  'js/riffwave.js',
  'js/sfxr.js',
  'js/codemirror/stringstream.js',
  'js/colorhelpers.js',
  'js/colors.js',
  'js/engine.js',
  'js/parser.js',
  'js/compiler.js',
  'js/soundbar.js',
];

let _ps = null;

export function verifyUpstream(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const srcDir = path.join(upstreamDir, 'src');
  if (!fs.existsSync(srcDir)) {
    throw new Error(`PuzzleScript source dir not found at ${srcDir}`);
  }
  const actualSha = execFileSync('git', ['-C', upstreamDir, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  if (actualSha !== PINNED_SHA) {
    throw new Error(`Upstream SHA mismatch: expected ${PINNED_SHA}, got ${actualSha}`);
  }
  return { upstreamDir, srcDir, sha: actualSha };
}

function installBrowserShims() {
  const storage = Object.create(null);
  globalThis.localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
    setItem(key, value) { storage[key] = String(value); },
    removeItem(key) { delete storage[key]; },
  };
  globalThis.document = {
    URL: 'headless://puzzlescript',
    body: {
      classList: { contains() { return false; } },
      addEventListener() {},
      removeEventListener() {},
    },
    createElement() {
      return {
        style: {},
        innerHTML: '',
        textContent: '',
        getContext() { return null; },
      };
    },
    getElementById() { return null; },
  };
  globalThis.window = globalThis;
  globalThis.lastDownTarget = null;
  globalThis.canvas = null;
  globalThis.input = globalThis.document.createElement('TEXTAREA');

  globalThis.canvasResize = () => {};
  globalThis.redraw = () => {};
  globalThis.forceRegenImages = () => {};
  globalThis.consolePrintFromRule = () => {};
  globalThis.consolePrint = () => {};
  globalThis.console_print_raw = () => {};
  globalThis.consoleError = () => {};
  globalThis.consoleCacheDump = () => {};
  globalThis.addToDebugTimeline = () => {};
  globalThis.killAudioButton = () => {};
  globalThis.showAudioButton = () => {};
  globalThis.regenSpriteImages = () => {};
  globalThis.jumpToLine = () => {};
  globalThis.printLevel = () => {};
  globalThis.playSound = () => {};
  globalThis.levelString = '';
  globalThis.inputString = '';
  globalThis.outputString = '';
  globalThis.editor = { getValue() { return globalThis.levelString; } };
  globalThis.UnitTestingThrow = (error) => { throw error; };
}

export function loadEngine(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  if (_ps) return _ps;
  const { srcDir } = verifyUpstream(upstreamDir);
  installBrowserShims();

  let allCode = '';
  for (const rel of SOURCE_FILES) {
    const code = fs.readFileSync(path.join(srcDir, rel), 'utf8');
    allCode += `\n// ---- ${rel} ----\n${code}\n`;
  }
  allCode += `
if (typeof playSound === "function") playSound = () => {};
if (typeof tryPlayEndLevelSound === "function") tryPlayEndLevelSound = () => {};
if (typeof tryPlayStartLevelSound === "function") tryPlayStartLevelSound = () => {};
if (typeof playSounds === "function") playSounds = () => {};
globalThis.__psBridge = {
  getLevel: () => level,
  getState: () => state,
  getWinning: () => winning,
  setWinning: (v) => { winning = v; },
  getAgaining: () => againing,
  setAgaining: (v) => { againing = v; },
  setUnitTesting: (v) => { unitTesting = v; },
  setLazyFunctionGeneration: (v) => { lazyFunctionGeneration = v; },
  getErrorCount: () => errorCount,
  getErrorStrings: () => errorStrings,
  resetErrors: () => {
    if (typeof resetParserErrorState === 'function') {
      resetParserErrorState();
    } else {
      errorStrings = [];
      errorCount = 0;
    }
  },
  compile: (cmd, src, seed) => compile(cmd, src, seed),
  processInput: (dir, dontDoWin, dontModify) => processInput(dir, dontDoWin, dontModify),
  backupLevel: () => backupLevel(),
  restoreLevel: (bak) => restoreLevel(bak),
  checkWin: (dontDoWin) => checkWin(dontDoWin),
};
`;
  vm.runInThisContext(allCode, { filename: 'puzzlescript_combined_sources.js' });

  globalThis.stripHTMLTags = (htmlStr) =>
    htmlStr
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => (
        { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[entity]
      ))
      .trim();

  _ps = globalThis.__psBridge;
  return _ps;
}

export function compileGame(gameSource, levelIndex = 0, seed = 42, upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const ps = loadEngine(upstreamDir);
  ps.setUnitTesting(false);
  ps.setLazyFunctionGeneration(false);
  globalThis.levelString = gameSource;
  ps.resetErrors();
  ps.setWinning(false);
  ps.setAgaining(false);
  ps.compile(['loadLevel', levelIndex], gameSource, seed);
  if (ps.getErrorCount() > 0) {
    const msgs = ps.getErrorStrings().map(globalThis.stripHTMLTags).join(' | ');
    throw new Error(`PuzzleScript compile failed (${ps.getErrorCount()} errors): ${msgs}`);
  }
  while (ps.getAgaining()) {
    ps.setAgaining(false);
    ps.processInput(-1, true, false);
  }
  ps.setWinning(false);
}

export function backupState() {
  return _ps.backupLevel();
}

export function restoreState(bak) {
  _ps.restoreLevel(bak);
  _ps.setWinning(false);
  _ps.setAgaining(false);
}

export function stepEngine(dir) {
  _ps.setWinning(false);
  _ps.processInput(dir, true, false);
  while (_ps.getAgaining()) {
    _ps.setAgaining(false);
    _ps.processInput(-1, true, false);
  }
}

export function isLevelWon() {
  const prevWinning = _ps.getWinning();
  _ps.setWinning(false);
  const res = _ps.checkWin(false);
  const won = Boolean(_ps.getWinning() || res === true);
  _ps.setWinning(prevWinning);
  return won;
}

export function getStateKey() {
  const objs = _ps.getLevel().objects;
  return Buffer.from(objs.buffer, objs.byteOffset, objs.byteLength).toString('base64');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function runReplay(gameSource, levelIndex, seed, actions, upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const t0 = performance.now();
  compileGame(gameSource, levelIndex, seed, upstreamDir);

  const hash = crypto.createHash('sha256');
  let won = isLevelWon();
  let movesTaken = 0;

  hash.update(`init:${getStateKey()}\n`);

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== 'number' || a < 0 || a > 4) {
      throw new Error(`Invalid PuzzleScript action code at index ${i}: ${a}`);
    }
    stepEngine(a);
    movesTaken++;
    const key = getStateKey();
    hash.update(`${i}:${a}:${key}\n`);
    if (isLevelWon()) {
      won = true;
      break;
    }
  }

  const finalStateKey = getStateKey();
  const finalStateHash = `sha256:${sha256Hex(finalStateKey)}`;
  const determinismHash = `sha256:${hash.digest('hex')}`;
  const elapsedMs = Number((performance.now() - t0).toFixed(3));
  const lev = _ps.getLevel();

  return {
    won,
    movesTaken,
    actionsExecuted: actions.slice(0, movesTaken),
    width: lev.width,
    height: lev.height,
    finalStateHash,
    determinismHash,
    elapsedMs,
    finalStateKey,
  };
}

export function solveBFS(gameSource, levelIndex = 0, seed = 42, options = {}) {
  const maxNodes = options.maxNodes ?? 200000;
  const maxDepth = options.maxDepth ?? 200;
  const actionSet = options.actionSet ?? [0, 1, 2, 3];
  const upstreamDir = options.upstreamDir ?? DEFAULT_UPSTREAM_DIR;

  const t0 = performance.now();
  compileGame(gameSource, levelIndex, seed, upstreamDir);

  const initKey = getStateKey();
  if (isLevelWon()) {
    return {
      solved: true,
      actions: [],
      expandedNodes: 0,
      visitedStates: 1,
      elapsedMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const visited = new Set([initKey]);
  const queue = [{ bak: backupState(), key: initKey, depth: 0 }];
  const parent = new Map();
  let head = 0;
  let expandedNodes = 0;

  while (head < queue.length && expandedNodes < maxNodes) {
    const node = queue[head++];
    if (node.depth >= maxDepth) continue;
    expandedNodes++;

    for (const dir of actionSet) {
      restoreState(node.bak);
      stepEngine(dir);
      const nextKey = getStateKey();
      if (nextKey === node.key) continue;

      if (isLevelWon()) {
        const actions = [dir];
        let cur = node.key;
        while (parent.has(cur)) {
          const p = parent.get(cur);
          actions.push(p.action);
          cur = p.prevKey;
        }
        actions.reverse();
        return {
          solved: true,
          actions,
          expandedNodes,
          visitedStates: visited.size + 1,
          elapsedMs: Number((performance.now() - t0).toFixed(3)),
        };
      }

      if (!visited.has(nextKey)) {
        visited.add(nextKey);
        parent.set(nextKey, { prevKey: node.key, action: dir });
        queue.push({ bak: backupState(), key: nextKey, depth: node.depth + 1 });
      }
    }
  }

  return {
    solved: false,
    actions: null,
    expandedNodes,
    visitedStates: visited.size,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
  };
}
